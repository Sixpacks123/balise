import { and, asc, eq, ilike, inArray, isNull, sql, type SQL } from 'drizzle-orm'
import { createError } from 'nuxt/server'
import { taskRefPattern, type CreateTaskInput, type TaskQuery, type UpdateTaskInput } from '#shared/schemas/tasks'
import type { Db } from '../db'
import { labels, projects, taskLabels, tasks } from '../db/schema'
import { getMemberRole, requireRole } from './access'
import { logActivity } from './activity'

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0]

const columns = {
  id: tasks.id,
  projectId: tasks.projectId,
  projectKey: projects.key,
  number: tasks.number,
  title: tasks.title,
  description: tasks.description,
  status: tasks.status,
  priority: tasks.priority,
  assigneeId: tasks.assigneeId,
  dueDate: tasks.dueDate,
  position: tasks.position,
  createdAt: tasks.createdAt,
  updatedAt: tasks.updatedAt
}

function selectTasks(db: Db | Tx, workspaceId: string, where: SQL | undefined) {
  return db
    .select(columns)
    .from(tasks)
    .innerJoin(projects, and(eq(projects.id, tasks.projectId), eq(projects.workspaceId, workspaceId)))
    .where(and(eq(tasks.workspaceId, workspaceId), where))
}

type TaskRow = Awaited<ReturnType<typeof selectTasks>>[number]

async function withLabels(db: Db | Tx, workspaceId: string, rows: TaskRow[]) {
  const ids = rows.map(row => row.id)
  const links = ids.length
    ? await db
        .select({ taskId: taskLabels.taskId, labelId: taskLabels.labelId })
        .from(taskLabels)
        .where(and(eq(taskLabels.workspaceId, workspaceId), inArray(taskLabels.taskId, ids)))
    : []
  return rows.map(row => ({
    ...row,
    ref: `${row.projectKey}-${row.number}`,
    labelIds: links.filter(link => link.taskId === row.id).map(link => link.labelId)
  }))
}

export type Task = Awaited<ReturnType<typeof withLabels>>[number]

function escapeLike(value: string) {
  return value.replace(/[\\%_]/g, '\\$&')
}

export async function listTasks(db: Db, actorId: string, workspaceId: string, query: TaskQuery) {
  await requireRole(db, workspaceId, actorId, 'viewer')
  const rows = await selectTasks(db, workspaceId, and(
    isNull(projects.archivedAt),
    query.projectId ? eq(tasks.projectId, query.projectId) : undefined,
    query.status?.length ? inArray(tasks.status, query.status) : undefined,
    query.assigneeId ? eq(tasks.assigneeId, query.assigneeId) : undefined,
    query.labelId
      ? inArray(tasks.id, db.select({ id: taskLabels.taskId }).from(taskLabels).where(and(eq(taskLabels.workspaceId, workspaceId), eq(taskLabels.labelId, query.labelId))))
      : undefined,
    query.q ? ilike(tasks.title, `%${escapeLike(query.q)}%`) : undefined
  ))
    .orderBy(asc(tasks.position), asc(tasks.number))
    .limit(query.limit)
  return withLabels(db, workspaceId, rows)
}

async function findTask(db: Db | Tx, workspaceId: string, where: SQL) {
  const [row] = await selectTasks(db, workspaceId, where)
  if (!row) {
    throw createError({ status: 404, message: 'Task not found' })
  }
  const [task] = await withLabels(db, workspaceId, [row])
  return task!
}

export async function getTask(db: Db, actorId: string, workspaceId: string, taskId: string) {
  await requireRole(db, workspaceId, actorId, 'viewer')
  return findTask(db, workspaceId, eq(tasks.id, taskId))
}

export function parseTaskRef(ref: string) {
  const match = taskRefPattern.exec(ref.trim().toUpperCase())
  if (!match) {
    throw createError({ status: 400, message: 'Task reference looks like KEY-123' })
  }
  return { key: match[1]!, number: Number(match[2]) }
}

export async function getTaskByRef(db: Db, actorId: string, workspaceId: string, ref: string) {
  await requireRole(db, workspaceId, actorId, 'viewer')
  const { key, number } = parseTaskRef(ref)
  return findTask(db, workspaceId, and(eq(projects.key, key), eq(tasks.number, number))!)
}

async function assertAssignee(db: Db, workspaceId: string, assigneeId: string | null | undefined) {
  if (assigneeId && !(await getMemberRole(db, workspaceId, assigneeId))) {
    throw createError({ status: 400, message: 'Assignee is not a member of this workspace' })
  }
}

async function assertLabels(db: Db, workspaceId: string, labelIds: string[] | undefined) {
  if (!labelIds?.length) {
    return
  }
  const found = await db.select({ id: labels.id }).from(labels).where(and(eq(labels.workspaceId, workspaceId), inArray(labels.id, labelIds)))
  if (found.length !== new Set(labelIds).size) {
    throw createError({ status: 400, message: 'Unknown label' })
  }
}

async function setLabels(tx: Tx, workspaceId: string, taskId: string, labelIds: string[]) {
  await tx.delete(taskLabels).where(and(eq(taskLabels.workspaceId, workspaceId), eq(taskLabels.taskId, taskId)))
  const unique = [...new Set(labelIds)]
  if (unique.length) {
    await tx.insert(taskLabels).values(unique.map(labelId => ({ workspaceId, taskId, labelId })))
  }
}

export async function createTask(db: Db, actorId: string, workspaceId: string, input: CreateTaskInput) {
  await requireRole(db, workspaceId, actorId, 'member')
  await assertAssignee(db, workspaceId, input.assigneeId)
  await assertLabels(db, workspaceId, input.labelIds)
  return db.transaction(async (tx) => {
    const [project] = await tx
      .update(projects)
      .set({ taskCounter: sql`${projects.taskCounter} + 1` })
      .where(and(eq(projects.workspaceId, workspaceId), eq(projects.id, input.projectId), isNull(projects.archivedAt)))
      .returning({ key: projects.key, number: projects.taskCounter })
    if (!project) {
      throw createError({ status: 404, message: 'Project not found' })
    }
    const { labelIds, ...fields } = input
    const [row] = await tx
      .insert(tasks)
      .values({ ...fields, workspaceId, number: project.number, position: project.number, createdById: actorId })
      .returning({ id: tasks.id })
    await setLabels(tx, workspaceId, row!.id, labelIds)
    const ref = `${project.key}-${project.number}`
    await logActivity(tx, { workspaceId, actorId, entityType: 'task', entityId: row!.id, action: 'created', data: { ref, title: input.title } })
    return findTask(tx, workspaceId, eq(tasks.id, row!.id))
  })
}

export async function updateTask(db: Db, actorId: string, workspaceId: string, taskId: string, input: UpdateTaskInput) {
  await requireRole(db, workspaceId, actorId, 'member')
  const before = await findTask(db, workspaceId, eq(tasks.id, taskId))
  await assertAssignee(db, workspaceId, input.assigneeId)
  await assertLabels(db, workspaceId, input.labelIds)
  const { labelIds, ...fields } = input
  return db.transaction(async (tx) => {
    await tx
      .update(tasks)
      .set({ ...fields, updatedAt: new Date() })
      .where(and(eq(tasks.workspaceId, workspaceId), eq(tasks.id, taskId)))
    if (labelIds) {
      await setLabels(tx, workspaceId, taskId, labelIds)
    }
    const data: Record<string, unknown> = { ref: before.ref, title: input.title ?? before.title, fields: Object.keys(input) }
    if (input.status && input.status !== before.status) {
      data.status = input.status
    }
    await logActivity(tx, { workspaceId, actorId, entityType: 'task', entityId: taskId, action: 'updated', data })
    return findTask(tx, workspaceId, eq(tasks.id, taskId))
  })
}

export async function deleteTask(db: Db, actorId: string, workspaceId: string, taskId: string) {
  await requireRole(db, workspaceId, actorId, 'member')
  const task = await findTask(db, workspaceId, eq(tasks.id, taskId))
  await db.transaction(async (tx) => {
    await tx.delete(tasks).where(and(eq(tasks.workspaceId, workspaceId), eq(tasks.id, taskId)))
    await logActivity(tx, { workspaceId, actorId, entityType: 'task', entityId: taskId, action: 'deleted', data: { ref: task.ref, title: task.title } })
  })
}
