import { and, desc, eq, gte, lte, ne, sql, type SQL } from 'drizzle-orm'
import { createError } from 'nuxt/server'
import type { LogTimeInput, TimeEntryQuery, UpdateTimeEntryInput } from '#shared/schemas/time'
import type { Db, Tx } from '../db'
import { projects, tasks, timeEntries, timers, users } from '../db/schema'
import { getProjectRole, hasRole, requireProjectRole, requireReader, requireRole, type ProjectScope } from './access'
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

/** A person logs at most a day of time on a given day. The lock keeps two writes of the same person from passing together. */
async function assertDayTotal(tx: Tx, workspaceId: string, userId: string, date: string, minutes: number, exceptId?: string) {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`time:${workspaceId}:${userId}`}))`)
  const [row] = await tx
    .select({ minutes: sql<number>`coalesce(sum(${timeEntries.minutes}), 0)`.mapWith(Number) })
    .from(timeEntries)
    .where(and(eq(timeEntries.workspaceId, workspaceId), eq(timeEntries.userId, userId), eq(timeEntries.date, date), exceptId ? ne(timeEntries.id, exceptId) : undefined))
  if (row!.minutes + minutes > maxEntryMinutes) {
    throw createError({ status: 400, message: `More than 24 hours would be logged on ${date}` })
  }
}

async function insertEntry(tx: Tx, actorId: string, workspaceId: string, task: { id: string, ref: string }, input: LogTimeInput) {
  await assertDayTotal(tx, workspaceId, actorId, input.date, input.minutes)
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
    await assertDayTotal(tx, workspaceId, actorId, input.date ?? entry.date, input.minutes ?? entry.minutes, entryId)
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
  const { visible } = await requireReader(db, workspaceId, actorId)
  const [timer] = await db
    .select({ taskId: timers.taskId, ref, title: tasks.title, startedAt: timers.startedAt })
    .from(timers)
    .innerJoin(tasks, and(eq(tasks.id, timers.taskId), eq(tasks.workspaceId, workspaceId)))
    .innerJoin(projects, eq(projects.id, tasks.projectId))
    .where(and(own(workspaceId, actorId), visible(tasks.projectId)))
  return timer ?? null
}

/**
 * Stops the running timer into a time entry on the day it started, of at least a minute.
 * A timer of more than a day is refused: cancel it and log the time by hand.
 * Without member access to the task any more, the timer is dropped without an entry.
 */
async function stopRunning(tx: Tx, actorId: string, workspaceId: string) {
  const [timer] = await tx.delete(timers).where(own(workspaceId, actorId)).returning()
  if (!timer) {
    return null
  }
  const minutes = Math.max(1, Math.round((Date.now() - timer.startedAt.getTime()) / 60000))
  if (minutes > maxEntryMinutes) {
    throw createError({ status: 409, message: 'The timer ran for more than a day: cancel it and log the time by hand' })
  }
  await publishPersonalEvent(tx, workspaceId, 'timer', actorId, 'stopped')
  const [task] = await tx
    .select({ id: tasks.id, projectId: tasks.projectId, ref })
    .from(tasks)
    .innerJoin(projects, eq(projects.id, tasks.projectId))
    .where(and(eq(tasks.workspaceId, workspaceId), eq(tasks.id, timer.taskId)))
  const role = task && await getProjectRole(tx, workspaceId, task.projectId, actorId)
  if (!task || !role || !hasRole(role, 'member')) {
    return { entryId: null }
  }
  return { entryId: await insertEntry(tx, actorId, workspaceId, task, { date: timer.day, minutes, note: '' }) }
}

/** Starting a timer stops the running one, which becomes a time entry. `day` is the person's local day. */
export async function startTimer(db: Db, actorId: string, workspaceId: string, taskId: string, day: string) {
  const task = await getTask(db, actorId, workspaceId, taskId)
  await requireProjectRole(db, workspaceId, task.projectId, actorId, 'member')
  const running = await getTimer(db, actorId, workspaceId)
  if (running?.taskId === taskId) {
    return running
  }
  await db.transaction(async (tx) => {
    await stopRunning(tx, actorId, workspaceId)
    const [started] = await tx.insert(timers).values({ workspaceId, userId: actorId, taskId, day }).onConflictDoNothing().returning({ taskId: timers.taskId })
    if (!started) {
      throw createError({ status: 409, message: 'Another timer was started at the same time' })
    }
    await publishPersonalEvent(tx, workspaceId, 'timer', actorId, 'started')
  })
  return (await getTimer(db, actorId, workspaceId))!
}

/** Stops the running timer and returns the time entry it made, or null when the task is no longer accessible. */
export async function stopTimer(db: Db, actorId: string, workspaceId: string) {
  await requireRole(db, workspaceId, actorId, 'viewer')
  const stopped = await db.transaction(tx => stopRunning(tx, actorId, workspaceId))
  if (!stopped) {
    throw createError({ status: 404, message: 'No timer running' })
  }
  return stopped.entryId ? findEntry(db, actorId, workspaceId, stopped.entryId) : null
}

/** Drops the running timer without a time entry. */
export async function cancelTimer(db: Db, actorId: string, workspaceId: string) {
  await requireRole(db, workspaceId, actorId, 'viewer')
  await db.transaction(async (tx) => {
    const [timer] = await tx.delete(timers).where(own(workspaceId, actorId)).returning({ taskId: timers.taskId })
    if (!timer) {
      throw createError({ status: 404, message: 'No timer running' })
    }
    await publishPersonalEvent(tx, workspaceId, 'timer', actorId, 'canceled')
  })
}

/** Time logged on a task by everyone, in minutes. */
export async function getTaskSpent(db: Db, actorId: string, workspaceId: string, taskId: string) {
  await getTask(db, actorId, workspaceId, taskId)
  const [row] = await db
    .select({ minutes: sql<number>`coalesce(sum(${timeEntries.minutes}), 0)`.mapWith(Number) })
    .from(timeEntries)
    .where(and(eq(timeEntries.workspaceId, workspaceId), eq(timeEntries.taskId, taskId)))
  return row!.minutes
}
