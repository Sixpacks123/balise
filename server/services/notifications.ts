import { and, asc, desc, eq, gt, inArray, isNotNull, isNull, lte, notInArray, or } from 'drizzle-orm'
import { createError } from 'nuxt/server'
import type { Db, Tx } from '../db'
import { gitlabItems, gitlabLinks, meetingParticipants, meetings, members, notifications, projects, reminders, tasks, webhooks } from '../db/schema'
import { hasRole, requireReader, requireRole } from './access'
import { publishPersonalEvent } from './activity'
import { getTask } from './tasks'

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

export async function listNotifications(db: Db, actorId: string, workspaceId: string) {
  const { role, visible } = await requireReader(db, workspaceId, actorId)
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
      meetingId: meetings.id,
      meetingTitle: meetings.title,
      meetingStartsAt: meetings.startsAt,
      webhookName: webhooks.name,
      readAt: notifications.readAt,
      createdAt: notifications.createdAt
    })
    .from(notifications)
    .leftJoin(tasks, and(eq(tasks.id, notifications.taskId), eq(tasks.workspaceId, workspaceId)))
    .leftJoin(gitlabItems, and(eq(gitlabItems.id, notifications.gitlabItemId), eq(gitlabItems.workspaceId, workspaceId)))
    .leftJoin(gitlabLinks, and(eq(gitlabLinks.id, gitlabItems.linkId), eq(gitlabLinks.workspaceId, workspaceId)))
    .leftJoin(meetings, and(eq(meetings.id, notifications.meetingId), eq(meetings.workspaceId, workspaceId)))
    .leftJoin(projects, and(eq(projects.workspaceId, workspaceId), or(eq(projects.id, tasks.projectId), eq(projects.id, gitlabLinks.projectId), eq(projects.id, meetings.projectId))))
    .leftJoin(webhooks, and(eq(webhooks.id, notifications.webhookId), eq(webhooks.workspaceId, workspaceId)))
    .where(and(
      eq(notifications.workspaceId, workspaceId),
      eq(notifications.userId, actorId),
      or(hasRole(role, 'admin') ? isNotNull(webhooks.id) : undefined, and(isNotNull(projects.id), visible(projects.id)))
    ))
    .orderBy(desc(notifications.createdAt))
    .limit(50)
  return rows.map(({ projectKey, number, mergeRequestIid, mergeRequestTitle, mergeRequestUrl, meetingId, meetingTitle, meetingStartsAt, webhookName, ...row }) => ({
    ...row,
    webhook: webhookName,
    ref: number === null ? null : `${projectKey}-${number}`,
    mergeRequest: mergeRequestIid === null ? null : { iid: mergeRequestIid, title: mergeRequestTitle!, url: mergeRequestUrl!, projectKey },
    meeting: meetingId === null ? null : { id: meetingId, title: meetingTitle!, startsAt: meetingStartsAt!, projectKey }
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

/** Participants are reminded of a meeting this many minutes before it starts. */
export const meetingReminderMinutes = 15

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

  const soon = await db
    .select({ meetingId: meetings.id, workspaceId: meetings.workspaceId, startsAt: meetings.startsAt, userId: meetingParticipants.userId })
    .from(meetings)
    .innerJoin(meetingParticipants, eq(meetingParticipants.meetingId, meetings.id))
    .innerJoin(members, and(eq(members.workspaceId, meetings.workspaceId), eq(members.userId, meetingParticipants.userId)))
    .innerJoin(projects, and(eq(projects.id, meetings.projectId), isNull(projects.archivedAt)))
    .where(and(gt(meetings.startsAt, now), lte(meetings.startsAt, new Date(now.getTime() + meetingReminderMinutes * 60 * 1000))))
  for (const row of soon) {
    await db.transaction(async (tx) => {
      const created = await tx
        .insert(notifications)
        .values({ workspaceId: row.workspaceId, userId: row.userId, meetingId: row.meetingId, kind: 'meeting_soon', key: `meeting_soon:${row.meetingId}:${row.startsAt.toISOString()}` })
        .onConflictDoNothing()
        .returning({ id: notifications.id })
      if (created.length) {
        sent++
        await notifyUser(tx, row.workspaceId, row.userId)
      }
    })
  }
  return sent
}
