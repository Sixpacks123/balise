import { randomUUID } from 'node:crypto'
import { and, eq, inArray, isNull } from 'drizzle-orm'
import { parseMentions, tunableNotificationKinds, type TunableNotificationKind } from '#shared/schemas/notifications'
import type { Db, Tx } from '../db'
import { members, notificationSettings, notifications, taskWatchers, users } from '../db/schema'
import { getProjectRole } from './access'
import { publishPersonalEvent } from './activity'

type NotificationKind = typeof notifications.$inferSelect['kind']

/** Followers are notified of the comments and status changes of a task. */
export async function watchTask(tx: Db | Tx, workspaceId: string, taskId: string, userIds: (string | null | undefined)[]) {
  const ids = [...new Set(userIds.filter((id): id is string => !!id))]
  if (ids.length) {
    await tx.insert(taskWatchers).values(ids.map(userId => ({ workspaceId, taskId, userId }))).onConflictDoNothing()
  }
}

/** Members mentioned as `@email` who can see the project: a mention of anyone else is plain text. */
export async function mentionedMembers(tx: Db | Tx, workspaceId: string, projectId: string, text: string) {
  const emails = parseMentions(text)
  if (!emails.length) {
    return []
  }
  const found = await tx
    .select({ userId: members.userId })
    .from(members)
    .innerJoin(users, eq(users.id, members.userId))
    .where(and(eq(members.workspaceId, workspaceId), inArray(users.email, emails), isNull(users.disabledAt)))
  return canSee(tx, workspaceId, projectId, found.map(row => row.userId))
}

async function canSee(tx: Db | Tx, workspaceId: string, projectId: string, userIds: string[]) {
  const roles = await Promise.all(userIds.map(userId => getProjectRole(tx as Db, workspaceId, projectId, userId)))
  return userIds.filter((_, index) => roles[index] !== null)
}

export async function taskWatcherIds(tx: Db | Tx, workspaceId: string, taskId: string) {
  const rows = await tx.select({ userId: taskWatchers.userId }).from(taskWatchers).where(and(eq(taskWatchers.workspaceId, workspaceId), eq(taskWatchers.taskId, taskId)))
  return rows.map(row => row.userId)
}

type Notice = {
  workspaceId: string
  actorId: string | null
  kind: NotificationKind
  userIds: (string | null | undefined)[]
  /** Users told of the same event by another notice */
  except?: string[]
  /** Same key, same event: a user gets it once. Left out, every call is a new event. */
  key?: string
  taskId?: string
  /** Recipients must see this project; left out for an intake request, seen by its author */
  projectId?: string
  commentId?: string
  intakeRequestId?: string
  gitlabItemId?: string
  webhookId?: string
}

/**
 * The one way to notify: never the actor nor whoever turned this kind off, then a personal event per recipient.
 * Returns the users notified, so that a caller can skip them for a weaker notice of the same event.
 */
export async function notify(tx: Db | Tx, notice: Notice) {
  let userIds = [...new Set(notice.userIds.filter((id): id is string => !!id && id !== notice.actorId && !notice.except?.includes(id)))]
  if (notice.projectId) {
    userIds = await canSee(tx, notice.workspaceId, notice.projectId, userIds)
  }
  if (!userIds.length) {
    return []
  }
  const settings = await tx
    .select({ userId: notificationSettings.userId, channels: notificationSettings.channels })
    .from(notificationSettings)
    .where(inArray(notificationSettings.userId, userIds))
  const muted = new Set(settings.filter(row => isTunable(notice.kind) && row.channels[notice.kind] === 'none').map(row => row.userId))
  const recipients = userIds.filter(userId => !muted.has(userId))
  if (!recipients.length) {
    return []
  }
  const key = notice.key ?? `${notice.kind}:${randomUUID()}`
  const created = await tx
    .insert(notifications)
    .values(recipients.map(userId => ({
      workspaceId: notice.workspaceId,
      userId,
      kind: notice.kind,
      key,
      taskId: notice.taskId,
      commentId: notice.commentId,
      intakeRequestId: notice.intakeRequestId,
      gitlabItemId: notice.gitlabItemId,
      webhookId: notice.webhookId,
      actorId: notice.actorId
    })))
    .onConflictDoNothing()
    .returning({ userId: notifications.userId })
  for (const { userId } of created) {
    await publishPersonalEvent(tx, notice.workspaceId, 'notification', userId, 'created', null)
  }
  return created.map(row => row.userId)
}

function isTunable(kind: NotificationKind): kind is TunableNotificationKind {
  return (tunableNotificationKinds as readonly string[]).includes(kind)
}
