import { and, eq, gt, inArray, isNull, or } from 'drizzle-orm'
import { notifications as enMessages } from '../../i18n/locales/en.json'
import { notifications as frMessages } from '../../i18n/locales/fr.json'
import type { Locale, PushSubscriptionInput } from '#shared/schemas/push'
import type { Db } from '../db'
import { gitlabItems, gitlabLinks, notifications, projects, pushSubscriptions, tasks, webhooks } from '../db/schema'
import { sendPush, type VapidConfig } from './web-push'

export const pushChannel = 'push_send'
/** Older notifications are not pushed, for instance those created before push was configured. */
const PUSH_WINDOW_MS = 60 * 60_000
const messages: Record<Locale, typeof enMessages> = { en: enMessages, fr: frMessages }

export async function listPushEndpoints(db: Db, userId: string, sessionId: string) {
  const rows = await db
    .select({ endpoint: pushSubscriptions.endpoint })
    .from(pushSubscriptions)
    .where(and(eq(pushSubscriptions.userId, userId), eq(pushSubscriptions.sessionId, sessionId)))
  return rows.map(row => row.endpoint)
}

export async function subscribePush(db: Db, userId: string, sessionId: string, input: PushSubscriptionInput) {
  const values = { userId, sessionId, p256dh: input.keys.p256dh, auth: input.keys.auth, locale: input.locale }
  await db
    .insert(pushSubscriptions)
    .values({ endpoint: input.endpoint, ...values })
    .onConflictDoUpdate({ target: pushSubscriptions.endpoint, set: values })
}

export async function unsubscribePush(db: Db, userId: string, endpoint: string) {
  await db.delete(pushSubscriptions).where(and(eq(pushSubscriptions.userId, userId), eq(pushSubscriptions.endpoint, endpoint)))
}

type PushedNotification = {
  workspaceId: string
  kind: typeof notifications.$inferSelect['kind']
  locale: Locale
  projectKey: string | null
  number: number | null
  title: string | null
  dueDate: string | null
  mergeRequestIid: string | null
  mergeRequestTitle: string | null
  mergeRequestUrl: string | null
  webhook: string | null
}

function message(notification: PushedNotification) {
  const text = messages[notification.locale]
  const workspace = `?workspace=${notification.workspaceId}`
  const body = notification.kind === 'due'
    ? text.due.replace('{date}', new Intl.DateTimeFormat(notification.locale, { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(notification.dueDate!)))
    : text[notification.kind]
  if (notification.webhook) {
    return { title: notification.webhook, body, url: `/settings/webhooks${workspace}` }
  }
  if (notification.mergeRequestIid) {
    return { title: `${notification.projectKey} !${notification.mergeRequestIid} ${notification.mergeRequestTitle}`, body, url: notification.mergeRequestUrl! }
  }
  return { title: `${notification.projectKey}-${notification.number} ${notification.title}`, body, url: `/projects/${notification.projectKey}/tasks/${notification.number}${workspace}` }
}

// System job: no actor, runs across workspaces.
export async function sendPendingPushes(db: Db, vapid: VapidConfig, now = new Date()) {
  const claimed = await db
    .update(notifications)
    .set({ pushedAt: now })
    .where(and(isNull(notifications.pushedAt), gt(notifications.createdAt, new Date(now.getTime() - PUSH_WINDOW_MS))))
    .returning({ id: notifications.id })
  if (!claimed.length) {
    return { sent: 0, failed: 0 }
  }
  const rows = await db
    .select({
      id: notifications.id,
      workspaceId: notifications.workspaceId,
      kind: notifications.kind,
      subscriptionId: pushSubscriptions.id,
      endpoint: pushSubscriptions.endpoint,
      p256dh: pushSubscriptions.p256dh,
      auth: pushSubscriptions.auth,
      locale: pushSubscriptions.locale,
      projectKey: projects.key,
      number: tasks.number,
      title: tasks.title,
      dueDate: tasks.dueDate,
      mergeRequestIid: gitlabItems.externalId,
      mergeRequestTitle: gitlabItems.title,
      mergeRequestUrl: gitlabItems.url,
      webhook: webhooks.name
    })
    .from(notifications)
    .innerJoin(pushSubscriptions, eq(pushSubscriptions.userId, notifications.userId))
    .leftJoin(tasks, and(eq(tasks.id, notifications.taskId), eq(tasks.workspaceId, notifications.workspaceId)))
    .leftJoin(gitlabItems, and(eq(gitlabItems.id, notifications.gitlabItemId), eq(gitlabItems.workspaceId, notifications.workspaceId)))
    .leftJoin(gitlabLinks, and(eq(gitlabLinks.id, gitlabItems.linkId), eq(gitlabLinks.workspaceId, notifications.workspaceId)))
    .leftJoin(projects, and(eq(projects.workspaceId, notifications.workspaceId), or(eq(projects.id, tasks.projectId), eq(projects.id, gitlabLinks.projectId))))
    .leftJoin(webhooks, and(eq(webhooks.id, notifications.webhookId), eq(webhooks.workspaceId, notifications.workspaceId)))
    .where(inArray(notifications.id, claimed.map(row => row.id)))

  let sent = 0
  let failed = 0
  await Promise.all(rows.map(async ({ id, subscriptionId, endpoint, p256dh, auth, ...row }) => {
    const status = await sendPush({ endpoint, p256dh, auth }, { tag: id, ...message(row) }, vapid)
    if (status !== null && status < 300) {
      sent++
      return
    }
    failed++
    // The browser unsubscribed or the subscription expired.
    if (status === 404 || status === 410) {
      await db.delete(pushSubscriptions).where(eq(pushSubscriptions.id, subscriptionId))
    }
  }))
  return { sent, failed }
}
