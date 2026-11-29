import { and, asc, count, eq, inArray, max } from 'drizzle-orm'
import { createError } from 'nuxt/server'
import {
  defaultStatusColors, requiredStatusCategories, statusCategoryFallback, taskStatuses,
  type CreateStatusInput, type TaskStatus, type UpdateStatusInput
} from '#shared/schemas/tasks'
import type { Db, Tx } from '../db'
import { projects, projectStatuses, tasks } from '../db/schema'
import { requireProjectRole } from './access'
import { logActivity } from './activity'
import { latestApprovals } from './approvals'
import { queueTaskPush } from './gitlab-issues'
import { scheduleNextOccurrenceOf } from './tasks'

const columns = {
  id: projectStatuses.id,
  projectId: projectStatuses.projectId,
  name: projectStatuses.name,
  category: projectStatuses.category,
  color: projectStatuses.color,
  position: projectStatuses.position
}

export type ProjectStatus = { [K in keyof typeof columns]: typeof projectStatuses.$inferSelect[K] }

const closed = (category: TaskStatus) => category === 'done' || category === 'canceled'

export async function insertDefaultStatuses(tx: Db | Tx, workspaceId: string, projectId: string) {
  await tx.insert(projectStatuses).values(taskStatuses.map((category, position) => ({ workspaceId, projectId, category, color: defaultStatusColors[category], position })))
}

/** Statuses of projects the caller already checked access to. */
export function statusesOf(db: Db | Tx, workspaceId: string, projectIds: string[]) {
  if (!projectIds.length) {
    return Promise.resolve([])
  }
  return db
    .select(columns)
    .from(projectStatuses)
    .where(and(eq(projectStatuses.workspaceId, workspaceId), inArray(projectStatuses.projectId, projectIds)))
    .orderBy(asc(projectStatuses.position))
}

export async function listStatuses(db: Db, actorId: string, workspaceId: string, projectId: string) {
  await requireProjectRole(db, workspaceId, projectId, actorId, 'viewer')
  return statusesOf(db, workspaceId, [projectId])
}

/** First status of a category in a project, or of the category it falls back to. */
export async function statusOf(tx: Db | Tx, workspaceId: string, projectId: string, category: TaskStatus): Promise<StatusColumns> {
  const rows = await statusesOf(tx, workspaceId, [projectId])
  for (let wanted: TaskStatus | undefined = category; wanted; wanted = statusCategoryFallback[wanted]) {
    const found = rows.find(row => row.category === wanted)
    if (found) {
      return { statusId: found.id, status: found.category, statusName: found.name }
    }
  }
  throw createError({ status: 409, message: 'This project has no status for new tasks' })
}

type StatusColumns = { statusId: string, status: TaskStatus, statusName: string | null }

/** A status of the project, by id; `missing` is the error status when it is not one, 400 for an input and 404 for a route. */
async function findStatus(db: Db | Tx, workspaceId: string, projectId: string, statusId: string, missing: 400 | 404 = 404) {
  const [row] = await db
    .select(columns)
    .from(projectStatuses)
    .where(and(eq(projectStatuses.workspaceId, workspaceId), eq(projectStatuses.projectId, projectId), eq(projectStatuses.id, statusId)))
  if (!row) {
    throw createError({ status: missing, message: missing === 400 ? 'Unknown status for this project' : 'Status not found' })
  }
  return row
}

/** Status columns of a task, from a status id of its project. */
export async function statusById(tx: Db | Tx, workspaceId: string, projectId: string, statusId: string): Promise<StatusColumns> {
  const row = await findStatus(tx, workspaceId, projectId, statusId, 400)
  return { statusId: row.id, status: row.category, statusName: row.name }
}

/**
 * Status columns of a task update. statusId wins and sets the category; a category alone moves the task
 * to the first status of that category, unless the task already is in it.
 */
export async function resolveStatus(tx: Db | Tx, workspaceId: string, projectId: string, input: { status?: TaskStatus, statusId?: string }, current: { status: TaskStatus }): Promise<Partial<StatusColumns>> {
  if (input.statusId) {
    return statusById(tx, workspaceId, projectId, input.statusId)
  }
  if (input.status && input.status !== current.status) {
    return statusOf(tx, workspaceId, projectId, input.status)
  }
  return {}
}

async function assertKeepsRequired(db: Db, workspaceId: string, status: ProjectStatus) {
  if (!requiredStatusCategories.includes(status.category)) {
    return
  }
  const [row] = await db
    .select({ n: count() })
    .from(projectStatuses)
    .where(and(eq(projectStatuses.workspaceId, workspaceId), eq(projectStatuses.projectId, status.projectId), eq(projectStatuses.category, status.category)))
  if (row!.n <= 1) {
    throw createError({ status: 409, message: `A project keeps at least one ${status.category} status` })
  }
}

async function assertUniqueName(db: Db | Tx, workspaceId: string, projectId: string, name: string, statusId?: string) {
  const rows = await statusesOf(db, workspaceId, [projectId])
  if (rows.some(row => row.id !== statusId && row.name?.toLowerCase() === name.toLowerCase())) {
    throw createError({ status: 409, message: `A status named ${name} already exists in this project` })
  }
}

async function logStatusChange(tx: Tx, actorId: string, workspaceId: string, projectId: string, data: Record<string, unknown>) {
  const [project] = await tx.select({ key: projects.key }).from(projects).where(and(eq(projects.workspaceId, workspaceId), eq(projects.id, projectId)))
  await logActivity(tx, { workspaceId, actorId, entityType: 'project', entityId: projectId, action: 'updated', data: { key: project!.key, fields: ['statuses'], ...data } })
}

/**
 * Moves the tasks of a status to another one, with the rules of a status change: tasks not approved
 * cannot be done, a recurring task done gets its next occurrence, and those that open or close go to GitLab.
 */
async function moveTasks(tx: Tx, actorId: string, workspaceId: string, from: ProjectStatus, to: ProjectStatus) {
  const moved = await tx
    .select({ id: tasks.id, number: tasks.number, title: tasks.title, key: projects.key })
    .from(tasks)
    .innerJoin(projects, and(eq(projects.id, tasks.projectId), eq(projects.workspaceId, workspaceId)))
    .where(and(eq(tasks.workspaceId, workspaceId), eq(tasks.statusId, from.id)))
  const done = to.category === 'done' && from.category !== 'done'
  if (done) {
    const approvals = await latestApprovals(tx, workspaceId, moved.map(task => task.id))
    const blocked = moved.filter(task => approvals.has(task.id) && approvals.get(task.id) !== 'approved')
    if (blocked.length) {
      throw createError({ status: 409, message: `${blocked.map(task => `${task.key}-${task.number}`).join(', ')} cannot be done before approval` })
    }
  }
  await tx
    .update(tasks)
    .set({ statusId: to.id, status: to.category, updatedAt: new Date() })
    .where(and(eq(tasks.workspaceId, workspaceId), eq(tasks.statusId, from.id)))
  for (const task of moved) {
    const data = { ref: `${task.key}-${task.number}`, title: task.title, fields: ['statusId'], status: to.category, statusName: to.name }
    await logActivity(tx, { workspaceId, actorId, entityType: 'task', entityId: task.id, action: 'updated', data })
    if (closed(from.category) !== closed(to.category)) {
      await queueTaskPush(tx, workspaceId, task.id)
    }
    if (done) {
      await scheduleNextOccurrenceOf(tx, actorId, workspaceId, task.id)
    }
  }
}

export async function createStatus(db: Db, actorId: string, workspaceId: string, projectId: string, input: CreateStatusInput) {
  await requireProjectRole(db, workspaceId, projectId, actorId, 'admin')
  await assertUniqueName(db, workspaceId, projectId, input.name)
  return db.transaction(async (tx) => {
    const [last] = await tx
      .select({ position: max(projectStatuses.position) })
      .from(projectStatuses)
      .where(and(eq(projectStatuses.workspaceId, workspaceId), eq(projectStatuses.projectId, projectId)))
    const [row] = await tx
      .insert(projectStatuses)
      .values({ workspaceId, projectId, name: input.name, category: input.category, color: input.color ?? 'neutral', position: (last?.position ?? -1) + 1 })
      .returning(columns)
    await logStatusChange(tx, actorId, workspaceId, projectId, { change: 'status_created', name: input.name })
    return row!
  })
}

export async function updateStatus(db: Db, actorId: string, workspaceId: string, projectId: string, statusId: string, input: UpdateStatusInput) {
  await requireProjectRole(db, workspaceId, projectId, actorId, 'admin')
  const before = await findStatus(db, workspaceId, projectId, statusId)
  if (input.category && input.category !== before.category) {
    await assertKeepsRequired(db, workspaceId, before)
  }
  if (input.name) {
    await assertUniqueName(db, workspaceId, projectId, input.name, statusId)
  }
  return db.transaction(async (tx) => {
    const [row] = await tx
      .update(projectStatuses)
      .set(input)
      .where(and(eq(projectStatuses.workspaceId, workspaceId), eq(projectStatuses.id, statusId)))
      .returning(columns)
    if (input.category && input.category !== before.category) {
      await moveTasks(tx, actorId, workspaceId, before, row!)
    }
    await logStatusChange(tx, actorId, workspaceId, projectId, { change: 'status_updated', name: row!.name })
    return row!
  })
}

/** A status still holding tasks needs a replacement status of the same project for them. */
export async function deleteStatus(db: Db, actorId: string, workspaceId: string, projectId: string, statusId: string, replacementId?: string) {
  await requireProjectRole(db, workspaceId, projectId, actorId, 'admin')
  const status = await findStatus(db, workspaceId, projectId, statusId)
  await assertKeepsRequired(db, workspaceId, status)
  const [used] = await db.select({ n: count() }).from(tasks).where(and(eq(tasks.workspaceId, workspaceId), eq(tasks.statusId, statusId)))
  if (used!.n && !replacementId) {
    throw createError({ status: 400, message: `Pick a status for the ${used!.n} tasks of this status` })
  }
  if (replacementId === statusId) {
    throw createError({ status: 400, message: 'A status cannot replace itself' })
  }
  const replacement = replacementId ? await findStatus(db, workspaceId, projectId, replacementId, 400) : null
  await db.transaction(async (tx) => {
    if (replacement) {
      await moveTasks(tx, actorId, workspaceId, status, replacement)
    }
    await tx.delete(projectStatuses).where(and(eq(projectStatuses.workspaceId, workspaceId), eq(projectStatuses.id, statusId)))
    await logStatusChange(tx, actorId, workspaceId, projectId, { change: 'status_deleted', name: status.name })
  })
}
