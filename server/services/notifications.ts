import { and, asc, desc, eq, inArray, isNotNull, isNull, lte, notInArray, or, sql } from 'drizzle-orm'
import { createError } from 'nuxt/server'
import type { Db, Tx } from '../db'
import { gitlabItems, gitlabLinks, members, notifications, projects, reminders, tasks, webhooks } from '../db/schema'
import { hasRole, projectScope, requireRole, type Role } from './access'
import { publishPersonalEvent } from './activity'
import { getTask } from './tasks'

/** Wakes the push job once the transaction commits */
export const pushChannel = 'push_send'

export async function notifyUser(tx: Db | Tx, workspaceId: string, userId: string) {
  await publishPersonalEvent(tx, workspaceId, 'notification', userId, 'created', null)
  await tx.execute(sql`select pg_notify(${pushChannel}, '')`)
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

/**
 * The notifications a user may still see: about a project visible to them, or about a webhook for admins.
 * Shared by the inbox and the push job, so that nothing reaches someone who lost access.
 */
export function selectVisibleNotifications(db: Db, workspaceId: string, userId: string, role: Role, ids?: string[]) {
  const visible = projectScope(db, workspaceId, userId, role)
  return db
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
      webhookName: webhooks.name,
      readAt: notifications.readAt,
      createdAt: notifications.createdAt
    })
    .from(notifications)
    .leftJoin(tasks, and(eq(tasks.id, notifications.taskId), eq(tasks.workspaceId, workspaceId)))
    .leftJoin(gitlabItems, and(eq(gitlabItems.id, notifications.gitlabItemId), eq(gitlabItems.workspaceId, workspaceId)))
    .leftJoin(gitlabLinks, and(eq(gitlabLinks.id, gitlabItems.linkId), eq(gitlabLinks.workspaceId, workspaceId)))
    .leftJoin(projects, and(eq(projects.workspaceId, workspaceId), or(eq(projects.id, tasks.projectId), eq(projects.id, gitlabLinks.projectId))))
    .leftJoin(webhooks, and(eq(webhooks.id, notifications.webhookId), eq(webhooks.workspaceId, workspaceId)))
    .where(and(
      eq(notifications.workspaceId, workspaceId),
      eq(notifications.userId, userId),
      ids ? inArray(notifications.id, ids) : undefined,
      or(hasRole(role, 'admin') ? isNotNull(webhooks.id) : undefined, and(isNotNull(projects.id), visible(projects.id)))
    ))
}

export async function listNotifications(db: Db, actorId: string, workspaceId: string) {
  const role = await requireRole(db, workspaceId, actorId, 'viewer')
  const rows = await selectVisibleNotifications(db, workspaceId, actorId, role)
    .orderBy(desc(notifications.createdAt))
    .limit(50)
  return rows.map(({ projectKey, number, mergeRequestIid, mergeRequestTitle, mergeRequestUrl, webhookName, ...row }) => ({
    ...row,
    webhook: webhookName,
    ref: number === null ? null : `${projectKey}-${number}`,
    mergeRequest: mergeRequestIid === null ? null : { iid: mergeRequestIid, title: mergeRequestTitle!, url: mergeRequestUrl!, projectKey }
  }))
}

export async function markNotificationsRead(db: Db, actorId: string, workspaceId: string) {
  await requireRole(db, workspaceId, actorId, 'viewer')
  await db
    .update(notifications)
    .set({ readAt: new Date() })
    .where(and(eq(notifications.workspaceId, workspaceId), eq(notifications.userId, actorId), isNull(notifications.readAt)))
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
