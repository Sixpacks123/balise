import { createHmac, timingSafeEqual } from 'node:crypto'
import { aliasedTable, and, eq, gt, inArray, isNull, lt, ne, or, sql } from 'drizzle-orm'
import { createError } from 'nuxt/server'
import { tunableNotificationKinds, type NotificationSettingsInput } from '#shared/schemas/notifications'
import type { Db } from '../db'
import { intakeRequests, notifications, notificationSettings, projects, tasks, users } from '../db/schema'

type Locale = 'en' | 'fr'
type Kind = typeof notifications.$inferSelect['kind']

export type MailConfig = {
  /** Base URL of the app, for the links */
  appUrl: string
  /** HMAC key of the unsubscribe links */
  unsubscribeKey: string
  instanceName: string
}

export type NotificationMail = { to: string, subject: string, text: string }

const DAY_MS = 24 * 3600_000
const PERIOD_MS = { daily: DAY_MS, weekly: 7 * DAY_MS } as const
/** Older notifications are left to the digest or the app: an email about them would come too late. */
const IMMEDIATE_WINDOW_MS = DAY_MS
/** A digest lists what was neither read nor emailed, from the last week at most. */
const DIGEST_WINDOW_MS = 7 * DAY_MS

const texts: Record<Locale, Record<Kind, string> & { someone: string, immediate: string, digest: string, open: string, unsubscribe: string }> = {
  en: {
    assigned: '{actor} assigned you',
    mentioned: '{actor} mentioned you',
    commented: '{actor} commented',
    status_changed: '{actor} changed the status',
    intake_decided: 'Your request was handled',
    reminder: 'Reminder',
    due: 'Due soon',
    review_requested: 'Review requested',
    pipeline_failed: 'Pipeline failed',
    agent_submitted: 'An agent submitted its work',
    approval_requested: 'Approval requested',
    approval_decided: 'Approval decided',
    webhook_disabled: 'A webhook was disabled',
    someone: 'Someone',
    immediate: '{count} new notification(s)',
    digest: 'Your digest: {count} unread notification(s)',
    open: 'Open your inbox',
    unsubscribe: 'Stop these emails'
  },
  fr: {
    assigned: '{actor} vous a assigné',
    mentioned: '{actor} vous a mentionné',
    commented: '{actor} a commenté',
    status_changed: '{actor} a changé le statut',
    intake_decided: 'Votre demande a été traitée',
    reminder: 'Rappel',
    due: 'Échéance proche',
    review_requested: 'Relecture demandée',
    pipeline_failed: 'Pipeline en échec',
    agent_submitted: 'Un agent a rendu son travail',
    approval_requested: 'Approbation demandée',
    approval_decided: 'Approbation décidée',
    webhook_disabled: 'Un webhook a été désactivé',
    someone: 'Quelqu\'un',
    immediate: '{count} nouvelle(s) notification(s)',
    digest: 'Votre résumé : {count} notification(s) non lue(s)',
    open: 'Ouvrir la boîte de réception',
    unsubscribe: 'Ne plus recevoir ces e-mails'
  }
}

export function unsubscribeToken(key: string, userId: string) {
  return createHmac('sha256', key).update(`unsubscribe:${userId}`).digest('base64url')
}

function unsubscribeUrl(config: MailConfig, userId: string) {
  const url = new URL('/unsubscribe', config.appUrl)
  url.searchParams.set('user', userId)
  url.searchParams.set('token', unsubscribeToken(config.unsubscribeKey, userId))
  return url.toString()
}

/** Turns every email channel back to the app and the digest off, from the link of an email: no session needed. */
export async function unsubscribe(db: Db, key: string, userId: string, token: string) {
  const expected = Buffer.from(unsubscribeToken(key, userId))
  if (expected.length !== Buffer.byteLength(token) || !timingSafeEqual(expected, Buffer.from(token))) {
    throw createError({ status: 403, message: 'Invalid unsubscribe link' })
  }
  const current = await getNotificationSettings(db, userId)
  const channels = Object.fromEntries(Object.entries(current.channels).map(([kind, channel]) => [kind, channel === 'email' ? 'app' : channel]))
  await saveNotificationSettings(db, userId, { ...current, digest: 'off', channels })
}

export async function getNotificationSettings(db: Db, userId: string) {
  const [row] = await db
    .select({ digest: notificationSettings.digest, locale: notificationSettings.locale, channels: notificationSettings.channels })
    .from(notificationSettings)
    .where(eq(notificationSettings.userId, userId))
  return row ?? { digest: 'off' as const, locale: 'en' as const, channels: {} }
}

export async function saveNotificationSettings(db: Db, userId: string, input: NotificationSettingsInput) {
  const values = { digest: input.digest, locale: input.locale, channels: input.channels }
  await db.insert(notificationSettings).values({ userId, ...values }).onConflictDoUpdate({ target: notificationSettings.userId, set: values })
  return getNotificationSettings(db, userId)
}

const actors = aliasedTable(users, 'actors')

function describe(db: Db, ids: string[]) {
  return db
    .select({
      id: notifications.id,
      userId: notifications.userId,
      kind: notifications.kind,
      actorName: actors.name,
      taskNumber: tasks.number,
      taskTitle: tasks.title,
      projectKey: projects.key,
      intakeTitle: intakeRequests.title
    })
    .from(notifications)
    .leftJoin(tasks, eq(tasks.id, notifications.taskId))
    .leftJoin(projects, eq(projects.id, tasks.projectId))
    .leftJoin(intakeRequests, eq(intakeRequests.id, notifications.intakeRequestId))
    .leftJoin(actors, eq(actors.id, notifications.actorId))
    .where(inArray(notifications.id, ids))
    .orderBy(notifications.createdAt)
}

type Item = Awaited<ReturnType<typeof describe>>[number]
type Recipient = { userId: string, email: string, locale: Locale }

function line(locale: Locale, item: Item, appUrl: string) {
  const t = texts[locale]
  const what = t[item.kind].replace('{actor}', item.actorName ?? t.someone)
  if (item.projectKey && item.taskNumber !== null) {
    const ref = `${item.projectKey}-${item.taskNumber}`
    return `- ${what}: ${ref} ${item.taskTitle}\n  ${new URL(`/projects/${item.projectKey}/tasks/${item.taskNumber}`, appUrl)}`
  }
  return `- ${what}${item.intakeTitle ? `: ${item.intakeTitle}` : ''}`
}

function compose(config: MailConfig, recipient: Recipient, items: Item[], heading: 'immediate' | 'digest'): NotificationMail {
  const t = texts[recipient.locale]
  const title = t[heading].replace('{count}', String(items.length))
  return {
    to: recipient.email,
    subject: `${config.instanceName}: ${title}`,
    text: [
      title,
      '',
      ...items.map(item => line(recipient.locale, item, config.appUrl)),
      '',
      `${t.open}: ${new URL('/inbox', config.appUrl)}`,
      `${t.unsubscribe}: ${unsubscribeUrl(config, recipient.userId)}`
    ].join('\n')
  }
}

async function recipients(db: Db, userIds: string[]) {
  if (!userIds.length) {
    return new Map<string, Recipient>()
  }
  const rows = await db
    .select({ userId: users.id, email: users.email, locale: sql<Locale>`coalesce(${notificationSettings.locale}, 'en')` })
    .from(users)
    .leftJoin(notificationSettings, eq(notificationSettings.userId, users.id))
    .where(and(inArray(users.id, userIds), isNull(users.disabledAt)))
  return new Map(rows.map(row => [row.userId, row]))
}

function byUser(items: Item[]) {
  const groups = new Map<string, Item[]>()
  for (const item of items) {
    groups.set(item.userId, [...groups.get(item.userId) ?? [], item])
  }
  return groups
}

/**
 * The emails due now: one per user for the notifications of a kind set to email, then the digests.
 * Each notification and each digest is claimed before it is returned, so that two runs never send it twice.
 */
export async function collectNotificationEmails(db: Db, config: MailConfig, now = new Date()) {
  const due = db
    .select({ id: notifications.id })
    .from(notifications)
    .innerJoin(notificationSettings, eq(notificationSettings.userId, notifications.userId))
    .where(and(
      isNull(notifications.emailedAt),
      isNull(notifications.readAt),
      gt(notifications.createdAt, new Date(now.getTime() - IMMEDIATE_WINDOW_MS)),
      inArray(notifications.kind, [...tunableNotificationKinds]),
      sql`${notificationSettings.channels} ->> ${notifications.kind}::text = 'email'`
    ))
    .limit(500)
    .for('update', { of: notifications, skipLocked: true })
  const claimed = await db.update(notifications).set({ emailedAt: now }).where(inArray(notifications.id, due)).returning({ id: notifications.id })

  const digests = await db
    .update(notificationSettings)
    .set({ digestSentAt: now })
    .where(and(
      ne(notificationSettings.digest, 'off'),
      or(
        isNull(notificationSettings.digestSentAt),
        and(eq(notificationSettings.digest, 'daily'), lt(notificationSettings.digestSentAt, new Date(now.getTime() - PERIOD_MS.daily))),
        and(eq(notificationSettings.digest, 'weekly'), lt(notificationSettings.digestSentAt, new Date(now.getTime() - PERIOD_MS.weekly)))
      )
    ))
    .returning({ userId: notificationSettings.userId })
  const digested = digests.length
    ? await db
        .update(notifications)
        .set({ emailedAt: now })
        .where(and(
          isNull(notifications.emailedAt),
          isNull(notifications.readAt),
          inArray(notifications.userId, digests.map(row => row.userId)),
          gt(notifications.createdAt, new Date(now.getTime() - DIGEST_WINDOW_MS))
        ))
        .returning({ id: notifications.id })
    : []

  const [immediate, summary] = await Promise.all([
    claimed.length ? describe(db, claimed.map(row => row.id)) : [],
    digested.length ? describe(db, digested.map(row => row.id)) : []
  ])
  const people = await recipients(db, [...new Set([...immediate, ...summary].map(item => item.userId))])
  const mails: NotificationMail[] = []
  for (const [heading, items] of [['immediate', immediate], ['digest', summary]] as const) {
    for (const [userId, group] of byUser(items)) {
      const recipient = people.get(userId)
      if (recipient) {
        mails.push(compose(config, recipient, group, heading))
      }
    }
  }
  return mails
}
