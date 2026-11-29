import { aliasedTable, and, asc, desc, eq, inArray, isNotNull, isNull, lte, notInArray, or } from 'drizzle-orm'
import type { NotificationFilter } from '#shared/schemas/notifications'
import { createError } from 'nuxt/server'
import type { Db, Tx } from '../db'
import { gitlabItems, gitlabLinks, intakeRequests, members, notifications, projects, reminders, taskWatchers, tasks, users, webhooks } from '../db/schema'
import { hasRole, requireReader, requireRole } from './access'
import { publishPersonalEvent } from './activity'
import { getTask } from './tasks'
import { watchTask } from './inbox'

export function notifyUser(tx: Db | Tx, workspaceId: string, userId: string) {
  return publishPersonalEvent(tx, workspaceId, 'notification', userId, 'created', null)
}

export async function listReminders(db: Db, actorId: string, workspaceId: string, taskId: string) {
  await requireRole(db, workspaceId, actorId, 'viewer')
  return db
    .select({ id: reminders.id, remindAt: reminders.remindAt, sentAt: reminders.sentAt })
    .from(reminders)
    .where(and(eq(reminders.workspaceId, workspaceId), eq(reminders.taskId, taskId), eq(reminders.userId, actorId)))
    .orderBy(asc(reminders.remindAt))
}

export async function createReminder(db: Db, actorId: string, workspaceId: string, taskId: string, remindAt: Date) {
  await getTask(db, actorId, workspaceId, taskId)
  const [reminder] = await db
    .insert(reminders)
    .values({ workspaceId, taskId, userId: actorId, remindAt })
    .returning({ id: reminders.id, remindAt: reminders.remindAt, sentAt: reminders.sentAt })
  return reminder!
}

export async function deleteReminder(db: Db, actorId: string, workspaceId: string, reminderId: string) {
  await requireRole(db, workspaceId, actorId, 'viewer')
  const [deleted] = await db
    .delete(reminders)
    .where(and(eq(reminders.workspaceId, workspaceId), eq(reminders.userId, actorId), eq(reminders.id, reminderId)))
    .returning({ id: reminders.id })
  if (!deleted) {
    throw createError({ status: 404, message: 'Reminder not found' })
  }
}

export async function listNotifications(db: Db, actorId: string, workspaceId: string, filter: NotificationFilter = 'all') {
  const { role, visible } = await requireReader(db, workspaceId, actorId)
  const actor = aliasedTable(users, 'actor')
  const rows = await db
    .select({
      id: notifications.id,
      kind: notifications.kind,
      taskId: tasks.id,
      projectKey: projects.key,
      number: tasks.number,
      title: tasks.title,
      dueDate: tasks.dueDate,
      mergeRequestIid: gitlabItems.externalId,
      mergeRequestTitle: gitlabItems.title,
      mergeRequestUrl: gitlabItems.url,
      actorName: actor.name,
      commentId: notifications.commentId,
      intakeTitle: intakeRequests.title,
      intakeStatus: intakeRequests.status,
      webhookName: webhooks.name,
      readAt: notifications.readAt,
      createdAt: notifications.createdAt
    })
    .from(notifications)
    .leftJoin(tasks, and(eq(tasks.id, notifications.taskId), eq(tasks.workspaceId, workspaceId)))
    .leftJoin(gitlabItems, and(eq(gitlabItems.id, notifications.gitlabItemId), eq(gitlabItems.workspaceId, workspaceId)))
    .leftJoin(gitlabLinks, and(eq(gitlabLinks.id, gitlabItems.linkId), eq(gitlabLinks.workspaceId, workspaceId)))
    .leftJoin(projects, and(eq(projects.workspaceId, workspaceId), or(eq(projects.id, tasks.projectId), eq(projects.id, gitlabLinks.projectId))))
    .leftJoin(intakeRequests, and(eq(intakeRequests.id, notifications.intakeRequestId), eq(intakeRequests.workspaceId, workspaceId)))
    .leftJoin(webhooks, and(eq(webhooks.id, notifications.webhookId), eq(webhooks.workspaceId, workspaceId)))
    .leftJoin(actor, eq(actor.id, notifications.actorId))
    .where(and(
      eq(notifications.workspaceId, workspaceId),
      eq(notifications.userId, actorId),
      // An intake request without its task is shown to its author only, a webhook to the admins; anything else needs its project to be visible.
      or(
        and(isNotNull(intakeRequests.id), isNull(tasks.id)),
        hasRole(role, 'admin') ? isNotNull(webhooks.id) : undefined,
        and(isNotNull(projects.id), visible(projects.id))
      ),
      filter === 'unread' ? isNull(notifications.readAt) : undefined,
      filter === 'mentions' ? eq(notifications.kind, 'mentioned') : undefined
    ))
    .orderBy(desc(notifications.createdAt))
    .limit(100)
  return rows.map(({ projectKey, number, mergeRequestIid, mergeRequestTitle, mergeRequestUrl, intakeTitle, intakeStatus, webhookName, ...row }) => ({
    ...row,
    webhook: webhookName,
    ref: number === null ? null : `${projectKey}-${number}`,
    mergeRequest: mergeRequestIid === null ? null : { iid: mergeRequestIid, title: mergeRequestTitle!, url: mergeRequestUrl!, projectKey },
    intake: intakeTitle === null ? null : { title: intakeTitle, status: intakeStatus! }
  }))
}

/** Marks the given notifications read, or all of them. */
export async function markNotificationsRead(db: Db, actorId: string, workspaceId: string, ids?: string[]) {
  await requireRole(db, workspaceId, actorId, 'viewer')
  await db
    .update(notifications)
    .set({ readAt: new Date() })
    .where(and(eq(notifications.workspaceId, workspaceId), eq(notifications.userId, actorId), isNull(notifications.readAt), ids ? inArray(notifications.id, ids) : undefined))
  await publishPersonalEvent(db, workspaceId, 'notification', actorId, 'read')
}

function isoDate(date: Date) {
  return date.toISOString().slice(0, 10)
}

// System job: no actor, runs across workspaces.
export async function sendReminders(db: Db, now = new Date()) {
  let sent = 0
  const due = await db
    .select({ id: reminders.id, workspaceId: reminders.workspaceId, taskId: reminders.taskId, userId: reminders.userId })
    .from(reminders)
    .where(and(isNull(reminders.sentAt), lte(reminders.remindAt, now)))
  for (const reminder of due) {
    await db.transaction(async (tx) => {
      await tx.update(reminders).set({ sentAt: now }).where(and(eq(reminders.workspaceId, reminder.workspaceId), eq(reminders.id, reminder.id)))
      const created = await tx
        .insert(notifications)
        .values({ workspaceId: reminder.workspaceId, userId: reminder.userId, taskId: reminder.taskId, kind: 'reminder', key: `reminder:${reminder.id}` })
        .onConflictDoNothing()
        .returning({ id: notifications.id })
      if (created.length) {
        sent++
        await notifyUser(tx, reminder.workspaceId, reminder.userId)
      }
    })
  }

  const tomorrow = isoDate(new Date(now.getTime() + 24 * 60 * 60 * 1000))
  const dueSoon = await db
    .select({ id: tasks.id, workspaceId: tasks.workspaceId, assigneeId: tasks.assigneeId, dueDate: tasks.dueDate })
    .from(tasks)
    .innerJoin(members, and(eq(members.workspaceId, tasks.workspaceId), eq(members.userId, tasks.assigneeId)))
    .innerJoin(projects, and(eq(projects.id, tasks.projectId), isNull(projects.archivedAt)))
    .where(and(inArray(tasks.dueDate, [isoDate(now), tomorrow]), notInArray(tasks.status, ['done', 'canceled'])))
  for (const task of dueSoon) {
    await db.transaction(async (tx) => {
      const created = await tx
        .insert(notifications)
        .values({ workspaceId: task.workspaceId, userId: task.assigneeId!, taskId: task.id, kind: 'due', key: `due:${task.id}:${task.dueDate}` })
        .onConflictDoNothing()
        .returning({ id: notifications.id })
      if (created.length) {
        sent++
        await notifyUser(tx, task.workspaceId, task.assigneeId!)
      }
    })
  }
  return sent
}

export async function getTaskFollow(db: Db, actorId: string, workspaceId: string, taskId: string) {
  await getTask(db, actorId, workspaceId, taskId)
  const [row] = await db
    .select({ userId: taskWatchers.userId })
    .from(taskWatchers)
    .where(and(eq(taskWatchers.workspaceId, workspaceId), eq(taskWatchers.taskId, taskId), eq(taskWatchers.userId, actorId)))
  return { following: !!row }
}

export async function setTaskFollow(db: Db, actorId: string, workspaceId: string, taskId: string, following: boolean) {
  await getTask(db, actorId, workspaceId, taskId)
  if (following) {
    await watchTask(db, workspaceId, taskId, [actorId])
  } else {
    await db.delete(taskWatchers).where(and(eq(taskWatchers.workspaceId, workspaceId), eq(taskWatchers.taskId, taskId), eq(taskWatchers.userId, actorId)))
  }
  return { following }
}
