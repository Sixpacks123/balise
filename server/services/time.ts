import { and, desc, eq, gte, lte, sql, type SQL } from 'drizzle-orm'
import { createError } from 'nuxt/server'
import type { LogTimeInput, TimeEntryQuery, UpdateTimeEntryInput } from '#shared/schemas/time'
import type { Db, Tx } from '../db'
import { projects, tasks, timeEntries, timers, users } from '../db/schema'
import { hasRole, requireProjectRole, requireReader, requireRole, type ProjectScope } from './access'
import { logActivity, publishPersonalEvent } from './activity'
import { getTask } from './tasks'

const entryLimit = 10000
const maxEntryMinutes = 24 * 60

const ref = sql<string>`${projects.key} || '-' || ${tasks.number}`

const columns = {
  id: timeEntries.id,
  taskId: timeEntries.taskId,
  ref,
  taskTitle: tasks.title,
  projectId: tasks.projectId,
  projectName: projects.name,
  userId: timeEntries.userId,
  userName: users.name,
  userEmail: users.email,
  date: timeEntries.date,
  minutes: timeEntries.minutes,
  note: timeEntries.note,
  createdAt: timeEntries.createdAt
}

function selectEntries(db: Db, workspaceId: string, where: SQL | undefined, visible?: ProjectScope) {
  return db
    .select(columns)
    .from(timeEntries)
    .innerJoin(tasks, and(eq(tasks.id, timeEntries.taskId), eq(tasks.workspaceId, workspaceId)))
    .innerJoin(projects, eq(projects.id, tasks.projectId))
    .innerJoin(users, eq(users.id, timeEntries.userId))
    .where(and(eq(timeEntries.workspaceId, workspaceId), visible?.(tasks.projectId), where))
}

export type TimeEntry = Awaited<ReturnType<typeof selectEntries>>[number]

/** Time entries of the projects the actor sees, latest day first. */
export async function listTimeEntries(db: Db, actorId: string, workspaceId: string, query: TimeEntryQuery) {
  const { visible } = await requireReader(db, workspaceId, actorId)
  return selectEntries(db, workspaceId, and(
    query.taskId ? eq(timeEntries.taskId, query.taskId) : undefined,
    query.userId ? eq(timeEntries.userId, query.userId) : undefined,
    query.projectId ? eq(tasks.projectId, query.projectId) : undefined,
    query.from ? gte(timeEntries.date, query.from) : undefined,
    query.to ? lte(timeEntries.date, query.to) : undefined
  ), visible)
    .orderBy(desc(timeEntries.date), desc(timeEntries.createdAt))
    .limit(entryLimit)
}

async function findEntry(db: Db, actorId: string, workspaceId: string, entryId: string) {
  const { visible } = await requireReader(db, workspaceId, actorId)
  const [entry] = await selectEntries(db, workspaceId, eq(timeEntries.id, entryId), visible)
  if (!entry) {
    throw createError({ status: 404, message: 'Time entry not found' })
  }
  return entry
}

async function insertEntry(tx: Tx, actorId: string, workspaceId: string, task: { id: string, ref: string }, input: LogTimeInput) {
  const [row] = await tx.insert(timeEntries).values({ ...input, workspaceId, taskId: task.id, userId: actorId }).returning({ id: timeEntries.id })
  await logActivity(tx, { workspaceId, actorId, entityType: 'task', entityId: task.id, action: 'time_logged', data: { ref: task.ref, minutes: input.minutes, date: input.date } })
  return row!.id
}

export async function logTime(db: Db, actorId: string, workspaceId: string, taskId: string, input: LogTimeInput) {
  const task = await getTask(db, actorId, workspaceId, taskId)
  await requireProjectRole(db, workspaceId, task.projectId, actorId, 'member')
  const id = await db.transaction(tx => insertEntry(tx, actorId, workspaceId, task, input))
  return findEntry(db, actorId, workspaceId, id)
}

export async function updateTimeEntry(db: Db, actorId: string, workspaceId: string, entryId: string, input: UpdateTimeEntryInput) {
  const entry = await findEntry(db, actorId, workspaceId, entryId)
  await requireProjectRole(db, workspaceId, entry.projectId, actorId, 'member')
  if (entry.userId !== actorId) {
    throw createError({ status: 403, message: 'Only its author can change a time entry' })
  }
  await db.transaction(async (tx) => {
    await tx.update(timeEntries).set({ ...input, updatedAt: new Date() }).where(and(eq(timeEntries.workspaceId, workspaceId), eq(timeEntries.id, entryId)))
    await logActivity(tx, { workspaceId, actorId, entityType: 'task', entityId: entry.taskId, action: 'time_updated', data: { ref: entry.ref, minutes: input.minutes ?? entry.minutes, date: input.date ?? entry.date } })
  })
  return findEntry(db, actorId, workspaceId, entryId)
}

export async function deleteTimeEntry(db: Db, actorId: string, workspaceId: string, entryId: string) {
  const entry = await findEntry(db, actorId, workspaceId, entryId)
  const role = await requireProjectRole(db, workspaceId, entry.projectId, actorId, 'member')
  if (entry.userId !== actorId && !hasRole(role, 'admin')) {
    throw createError({ status: 403, message: 'Only its author or an admin can delete a time entry' })
  }
  await db.transaction(async (tx) => {
    await tx.delete(timeEntries).where(and(eq(timeEntries.workspaceId, workspaceId), eq(timeEntries.id, entryId)))
    await logActivity(tx, { workspaceId, actorId, entityType: 'task', entityId: entry.taskId, action: 'time_deleted', data: { ref: entry.ref, minutes: entry.minutes, date: entry.date } })
  })
}

const own = (workspaceId: string, userId: string) => and(eq(timers.workspaceId, workspaceId), eq(timers.userId, userId))

/** The running timer of the actor, or null. */
export async function getTimer(db: Db, actorId: string, workspaceId: string) {
  await requireRole(db, workspaceId, actorId, 'viewer')
  const [timer] = await db
    .select({ taskId: timers.taskId, ref, title: tasks.title, startedAt: timers.startedAt })
    .from(timers)
    .innerJoin(tasks, eq(tasks.id, timers.taskId))
    .innerJoin(projects, eq(projects.id, tasks.projectId))
    .where(own(workspaceId, actorId))
  return timer ?? null
}

/** Stops the running timer into a time entry on the day it started, of one minute to a day. */
async function stopRunning(tx: Tx, actorId: string, workspaceId: string) {
  const [timer] = await tx.delete(timers).where(own(workspaceId, actorId)).returning()
  if (!timer) {
    return null
  }
  const [task] = await tx.select({ id: tasks.id, ref }).from(tasks).innerJoin(projects, eq(projects.id, tasks.projectId)).where(eq(tasks.id, timer.taskId))
  const minutes = Math.min(maxEntryMinutes, Math.max(1, Math.round((Date.now() - timer.startedAt.getTime()) / 60000)))
  const id = await insertEntry(tx, actorId, workspaceId, task!, { date: timer.startedAt.toISOString().slice(0, 10), minutes, note: '' })
  await publishPersonalEvent(tx, workspaceId, 'timer', actorId, 'stopped')
  return id
}

/** Starting a timer stops the running one, which becomes a time entry. */
export async function startTimer(db: Db, actorId: string, workspaceId: string, taskId: string) {
  const task = await getTask(db, actorId, workspaceId, taskId)
  await requireProjectRole(db, workspaceId, task.projectId, actorId, 'member')
  const running = await getTimer(db, actorId, workspaceId)
  if (running?.taskId === taskId) {
    return running
  }
  await db.transaction(async (tx) => {
    await stopRunning(tx, actorId, workspaceId)
    await tx.insert(timers).values({ workspaceId, userId: actorId, taskId })
    await publishPersonalEvent(tx, workspaceId, 'timer', actorId, 'started')
  })
  return (await getTimer(db, actorId, workspaceId))!
}

/** Stops the running timer and returns the time entry it made. */
export async function stopTimer(db: Db, actorId: string, workspaceId: string) {
  await requireRole(db, workspaceId, actorId, 'viewer')
  const id = await db.transaction(tx => stopRunning(tx, actorId, workspaceId))
  if (!id) {
    throw createError({ status: 404, message: 'No timer running' })
  }
  return findEntry(db, actorId, workspaceId, id)
}
