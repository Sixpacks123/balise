import { and, eq, gt, isNull, ne } from 'drizzle-orm'
import { notifications as enMessages } from '../../i18n/locales/en.json'
import { notifications as frMessages } from '../../i18n/locales/fr.json'
import type { Locale } from '#shared/schemas/locales'
import type { PushSubscriptionInput } from '#shared/schemas/push'
import type { Db } from '../db'
import { notifications, pushSubscriptions, sessions } from '../db/schema'
import { getMemberRole } from './access'
import { selectVisibleNotifications } from './notifications'
import { sendPush, type VapidConfig } from './web-push'

/** Older notifications are not pushed, for instance those created before push was configured. */
const PUSH_WINDOW_MS = 60 * 60_000
const CONCURRENCY = 10
const messages: Record<Locale, typeof enMessages> = { en: enMessages, fr: frMessages }

export async function getPushSubscription(db: Db, userId: string, sessionId: string) {
  const [row] = await db
    .select({ endpoint: pushSubscriptions.endpoint, locale: pushSubscriptions.locale })
    .from(pushSubscriptions)
    .where(and(eq(pushSubscriptions.userId, userId), eq(pushSubscriptions.sessionId, sessionId)))
  return row ?? null
}

/** One subscription per session; a browser that changes hands goes to the session now using it. */
export async function subscribePush(db: Db, userId: string, sessionId: string, input: PushSubscriptionInput) {
  const values = { userId, endpoint: input.endpoint, p256dh: input.keys.p256dh, auth: input.keys.auth, locale: input.locale }
  await db.transaction(async (tx) => {
    await tx.delete(pushSubscriptions).where(and(eq(pushSubscriptions.endpoint, input.endpoint), ne(pushSubscriptions.sessionId, sessionId)))
    await tx
      .insert(pushSubscriptions)
      .values({ sessionId, ...values })
      .onConflictDoUpdate({ target: pushSubscriptions.sessionId, set: values })
  })
}

export async function unsubscribePush(db: Db, userId: string, endpoint: string) {
  await db.delete(pushSubscriptions).where(and(eq(pushSubscriptions.userId, userId), eq(pushSubscriptions.endpoint, endpoint)))
}

/** Browsers of the user whose session is still valid */
function activeSubscriptions(db: Db, userId: string, now: Date) {
  return db
    .select({ id: pushSubscriptions.id, endpoint: pushSubscriptions.endpoint, p256dh: pushSubscriptions.p256dh, auth: pushSubscriptions.auth, locale: pushSubscriptions.locale })
    .from(pushSubscriptions)
    .innerJoin(sessions, and(eq(sessions.id, pushSubscriptions.sessionId), gt(sessions.expiresAt, now)))
    .where(eq(pushSubscriptions.userId, userId))
}

type PendingPush = Awaited<ReturnType<typeof selectVisibleNotifications>>[number] & { workspaceId: string, locale: Locale }

function clip(text: string, length: number) {
  return text.length > length ? `${text.slice(0, length - 1)}…` : text
}

/** Title and body stay short: the encrypted payload must fit in one 4096-byte record. */
function message(push: PendingPush) {
  const text = messages[push.locale]
  const workspace = `?workspace=${push.workspaceId}`
  const due = push.dueDate
    ? text.due.replace('{date}', new Intl.DateTimeFormat(push.locale, { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(push.dueDate)))
    : text.title
  const body = clip(push.kind === 'due' ? due : text[push.kind], 300)
  if (push.webhookName) {
    return { title: clip(push.webhookName, 200), body, url: `/settings/webhooks${workspace}` }
  }
  if (push.mergeRequestIid) {
    return { title: clip(`${push.projectKey} !${push.mergeRequestIid} ${push.mergeRequestTitle}`, 200), body, url: push.mergeRequestUrl! }
  }
  return { title: clip(`${push.projectKey}-${push.number} ${push.title}`, 200), body, url: `/projects/${push.projectKey}/tasks/${push.number}${workspace}` }
}

/**
 * System job: no actor, runs across workspaces. Every pending notification is marked first, so each one
 * is pushed at most once, even with several servers. Only those of the last hour that the user may still
 * see are sent.
 */
export async function sendPendingPushes(db: Db, vapid: VapidConfig, now = new Date()) {
  const claimed = await db
    .update(notifications)
    .set({ pushedAt: now })
    .where(isNull(notifications.pushedAt))
    .returning({ id: notifications.id, workspaceId: notifications.workspaceId, userId: notifications.userId, createdAt: notifications.createdAt })
  const recipients = Map.groupBy(claimed.filter(row => row.createdAt.getTime() > now.getTime() - PUSH_WINDOW_MS), row => `${row.workspaceId}:${row.userId}`)

  const sends: { push: PendingPush, subscription: Awaited<ReturnType<typeof activeSubscriptions>>[number] }[] = []
  for (const rows of recipients.values()) {
    const { workspaceId, userId } = rows[0]!
    const subscriptions = await activeSubscriptions(db, userId, now)
    const role = subscriptions.length ? await getMemberRole(db, workspaceId, userId) : null
    if (!role) {
      continue
    }
    const visible = await selectVisibleNotifications(db, workspaceId, userId, role, rows.map(row => row.id))
    for (const notification of visible) {
      for (const subscription of subscriptions) {
        sends.push({ push: { ...notification, workspaceId, locale: subscription.locale }, subscription })
      }
    }
  }

  let sent = 0
  let failed = 0
  for (let start = 0; start < sends.length; start += CONCURRENCY) {
    await Promise.all(sends.slice(start, start + CONCURRENCY).map(async ({ push, subscription }) => {
      const status = await sendPush(subscription, { tag: push.id, ...message(push) }, vapid)
      if (status !== null && status < 300) {
        sent++
        return
      }
      failed++
      // Unsubscribed or expired (404, 410), or created with other VAPID keys (403)
      if (status === 403 || status === 404 || status === 410) {
        await db.delete(pushSubscriptions).where(eq(pushSubscriptions.id, subscription.id))
      }
    }))
  }
  return { sent, failed }
}
