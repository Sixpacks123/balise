import { randomUUID } from 'node:crypto'
import { and, asc, desc, eq, isNotNull, isNull, sql } from 'drizzle-orm'
import { createError } from 'nuxt/server'
import type { ConvertTodoInput, CreateTodoInput, UpdateTodoInput } from '#shared/schemas/todos'
import type { Db } from '../db'
import { todos } from '../db/schema'
import { requireRole } from './access'
import { publishEvent } from './activity'
import { assertNewTask, getTask, insertTask } from './tasks'

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0]

// Personal data: no activity log, the event only tells the owner's other tabs to refresh.
function notifyOwner(tx: Db | Tx, workspaceId: string, userId: string, action: string) {
  return publishEvent(tx, workspaceId, { id: randomUUID(), entityType: 'todo', entityId: userId, action, actorId: userId, createdAt: new Date() })
}

const columns = {
  id: todos.id,
  title: todos.title,
  notes: todos.notes,
  dueDate: todos.dueDate,
  doneAt: todos.doneAt,
  createdAt: todos.createdAt,
  updatedAt: todos.updatedAt
}

function own(workspaceId: string, userId: string, todoId?: string) {
  return and(eq(todos.workspaceId, workspaceId), eq(todos.userId, userId), todoId ? eq(todos.id, todoId) : undefined)
}

export async function listTodos(db: Db, actorId: string, workspaceId: string, query: { done: boolean }) {
  await requireRole(db, workspaceId, actorId, 'viewer')
  const where = and(own(workspaceId, actorId), query.done ? isNotNull(todos.doneAt) : isNull(todos.doneAt))
  return query.done
    ? db.select(columns).from(todos).where(where).orderBy(desc(todos.doneAt)).limit(100)
    : db.select(columns).from(todos).where(where).orderBy(sql`${todos.dueDate} asc nulls last`, asc(todos.createdAt)).limit(500)
}

export async function createTodo(db: Db, actorId: string, workspaceId: string, input: CreateTodoInput) {
  await requireRole(db, workspaceId, actorId, 'viewer')
  return db.transaction(async (tx) => {
    const [todo] = await tx.insert(todos).values({ ...input, workspaceId, userId: actorId }).returning(columns)
    await notifyOwner(tx, workspaceId, actorId, 'created')
    return todo!
  })
}

export async function updateTodo(db: Db, actorId: string, workspaceId: string, todoId: string, input: UpdateTodoInput) {
  await requireRole(db, workspaceId, actorId, 'viewer')
  const { done, ...fields } = input
  return db.transaction(async (tx) => {
    const [todo] = await tx
      .update(todos)
      .set({ ...fields, ...(done === undefined ? {} : { doneAt: done ? new Date() : null }), updatedAt: new Date() })
      .where(own(workspaceId, actorId, todoId))
      .returning(columns)
    if (!todo) {
      throw createError({ status: 404, message: 'To-do not found' })
    }
    await notifyOwner(tx, workspaceId, actorId, 'updated')
    return todo
  })
}

export async function deleteTodo(db: Db, actorId: string, workspaceId: string, todoId: string) {
  await requireRole(db, workspaceId, actorId, 'viewer')
  await db.transaction(async (tx) => {
    const [deleted] = await tx.delete(todos).where(own(workspaceId, actorId, todoId)).returning({ id: todos.id })
    if (!deleted) {
      throw createError({ status: 404, message: 'To-do not found' })
    }
    await notifyOwner(tx, workspaceId, actorId, 'deleted')
  })
}

/** Turns a to-do into a task of a project, assigned to its owner. The to-do is removed. */
export async function convertTodo(db: Db, actorId: string, workspaceId: string, todoId: string, input: ConvertTodoInput) {
  await requireRole(db, workspaceId, actorId, 'viewer')
  const [todo] = await db.select(columns).from(todos).where(own(workspaceId, actorId, todoId))
  if (!todo) {
    throw createError({ status: 404, message: 'To-do not found' })
  }
  const task = {
    projectId: input.projectId,
    parentId: null,
    title: todo.title,
    description: todo.notes,
    status: input.status,
    priority: input.priority,
    assigneeId: actorId,
    dueDate: todo.dueDate,
    recurrence: null,
    labelIds: [],
    milestoneId: null,
    cycleId: null,
    releaseIds: []
  }
  await assertNewTask(db, actorId, workspaceId, task)
  const taskId = await db.transaction(async (tx) => {
    const [deleted] = await tx.delete(todos).where(own(workspaceId, actorId, todoId)).returning({ id: todos.id })
    if (!deleted) {
      throw createError({ status: 404, message: 'To-do not found' })
    }
    await notifyOwner(tx, workspaceId, actorId, 'deleted')
    return insertTask(tx, actorId, workspaceId, task)
  })
  return getTask(db, actorId, workspaceId, taskId)
}
