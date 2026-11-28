import { randomUUID } from 'node:crypto'
import { and, asc, desc, eq, inArray, isNull, lte, notInArray } from 'drizzle-orm'
import { createError } from 'nuxt/server'
import type { Db } from '../db'
import { members, notifications, projects, reminders, tasks } from '../db/schema'
import { requireRole } from './access'
import { publishEvent } from './activity'

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0]

function notifyUser(tx: Db | Tx, workspaceId: string, userId: string) {
  return publishEvent(tx, workspaceId, { id: randomUUID(), entityType: 'notification', entityId: userId, action: 'created', actorId: null, createdAt: new Date() })
}

async function assertTask(db: Db, workspaceId: string, taskId: string) {
  const task = await db.query.tasks.findFirst({ columns: { id: true }, where: and(eq(tasks.workspaceId, workspaceId), eq(tasks.id, taskId)) })
  if (!task) {
    throw createError({ status: 404, message: 'Task not found' })
  }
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
  await requireRole(db, workspaceId, actorId, 'viewer')
  await assertTask(db, workspaceId, taskId)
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

export async function listNotifications(db: Db, actorId: string, workspaceId: string) {
  await requireRole(db, workspaceId, actorId, 'viewer')
  const rows = await db
    .select({
      id: notifications.id,
      kind: notifications.kind,
      taskId: tasks.id,
      projectKey: projects.key,
      number: tasks.number,
      title: tasks.title,
      dueDate: tasks.dueDate,
      readAt: notifications.readAt,
      createdAt: notifications.createdAt
    })
    .from(notifications)
    .innerJoin(tasks, and(eq(tasks.id, notifications.taskId), eq(tasks.workspaceId, workspaceId)))
    .innerJoin(projects, eq(projects.id, tasks.projectId))
    .where(and(eq(notifications.workspaceId, workspaceId), eq(notifications.userId, actorId)))
    .orderBy(desc(notifications.createdAt))
    .limit(50)
  return rows.map(({ projectKey, number, ...row }) => ({ ...row, ref: `${projectKey}-${number}` }))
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
      await tx.update(reminders).set({ sentAt: now }).where(eq(reminders.id, reminder.id))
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
