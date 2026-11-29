import { and, eq, inArray, isNull, or } from 'drizzle-orm'
import { alias } from 'drizzle-orm/pg-core'
import { createError } from 'nuxt/server'
import type { Db } from '../db'
import { projects, taskRelations, tasks } from '../db/schema'
import { requireProjectRole, requireReader } from './access'
import { logActivity } from './activity'
import { addComment } from './comments'
import { getTask, updateTask } from './tasks'

const other = alias(tasks, 'other')

/** Tasks related to this one, the original it duplicates, and its duplicates; only those the actor sees. */
export async function listTaskRelations(db: Db, actorId: string, workspaceId: string, taskId: string) {
  const { visible } = await requireReader(db, workspaceId, actorId)
  await getTask(db, actorId, workspaceId, taskId)
  const rows = await db
    .select({ taskId: taskRelations.taskId, relatedId: taskRelations.relatedId, kind: taskRelations.kind, id: other.id, number: other.number, title: other.title, status: other.status, key: projects.key })
    .from(taskRelations)
    .innerJoin(other, and(eq(other.workspaceId, workspaceId), isNull(other.deletedAt), or(and(eq(taskRelations.taskId, taskId), eq(other.id, taskRelations.relatedId)), and(eq(taskRelations.relatedId, taskId), eq(other.id, taskRelations.taskId)))))
    .innerJoin(projects, eq(projects.id, other.projectId))
    .where(and(eq(taskRelations.workspaceId, workspaceId), or(eq(taskRelations.taskId, taskId), eq(taskRelations.relatedId, taskId)), visible(other.projectId)))
    .orderBy(projects.key, other.number)
  const item = (row: typeof rows[number]) => ({ id: row.id, ref: `${row.key}-${row.number}`, title: row.title, status: row.status })
  return {
    related: rows.filter(row => row.kind === 'related').map(item),
    duplicateOf: rows.filter(row => row.kind === 'duplicate' && row.taskId === taskId).map(item)[0] ?? null,
    duplicates: rows.filter(row => row.kind === 'duplicate' && row.relatedId === taskId).map(item)
  }
}

/** The actor edits the first task, and must see the second; both are in the workspace. */
async function pair(db: Db, actorId: string, workspaceId: string, taskId: string, otherId: string) {
  if (taskId === otherId) {
    throw createError({ status: 400, message: 'A task cannot be related to itself' })
  }
  const task = await getTask(db, actorId, workspaceId, taskId)
  await requireProjectRole(db, workspaceId, task.projectId, actorId, 'member')
  const target = await getTask(db, actorId, workspaceId, otherId)
  return { task, target }
}

function existing(db: Db, workspaceId: string, a: string, b: string) {
  return db
    .select({ taskId: taskRelations.taskId, relatedId: taskRelations.relatedId, kind: taskRelations.kind })
    .from(taskRelations)
    .where(and(eq(taskRelations.workspaceId, workspaceId), or(and(eq(taskRelations.taskId, a), eq(taskRelations.relatedId, b)), and(eq(taskRelations.taskId, b), eq(taskRelations.relatedId, a)))))
}

export async function relateTasks(db: Db, actorId: string, workspaceId: string, taskId: string, otherId: string) {
  const { task, target } = await pair(db, actorId, workspaceId, taskId, otherId)
  if ((await existing(db, workspaceId, taskId, otherId)).length) {
    return listTaskRelations(db, actorId, workspaceId, taskId)
  }
  const [first, second] = [taskId, otherId].sort() as [string, string]
  await db.transaction(async (tx) => {
    await tx.insert(taskRelations).values({ workspaceId, taskId: first, relatedId: second, kind: 'related' })
    await logActivity(tx, { workspaceId, actorId, entityType: 'task', entityId: taskId, action: 'related', data: { ref: task.ref, other: target.ref } })
  })
  return listTaskRelations(db, actorId, workspaceId, taskId)
}

/** Removes a related link or a duplicate mark between the two tasks. A task closed as duplicate stays closed. */
export async function unrelateTasks(db: Db, actorId: string, workspaceId: string, taskId: string, otherId: string) {
  const { task, target } = await pair(db, actorId, workspaceId, taskId, otherId)
  await db.transaction(async (tx) => {
    const removed = await tx
      .delete(taskRelations)
      .where(and(eq(taskRelations.workspaceId, workspaceId), or(and(eq(taskRelations.taskId, taskId), eq(taskRelations.relatedId, otherId)), and(eq(taskRelations.taskId, otherId), eq(taskRelations.relatedId, taskId)))))
      .returning({ kind: taskRelations.kind })
    if (!removed.length) {
      throw createError({ status: 404, message: 'These tasks are not related' })
    }
    await logActivity(tx, { workspaceId, actorId, entityType: 'task', entityId: taskId, action: 'unrelated', data: { ref: task.ref, other: target.ref } })
  })
  return listTaskRelations(db, actorId, workspaceId, taskId)
}

/** Closes the task as canceled, links it to the original and leaves a comment that points to it. */
export async function markDuplicate(db: Db, actorId: string, workspaceId: string, taskId: string, originalId: string) {
  const { task, target } = await pair(db, actorId, workspaceId, taskId, originalId)
  const [originalOf] = await db
    .select({ id: taskRelations.relatedId })
    .from(taskRelations)
    .where(and(eq(taskRelations.workspaceId, workspaceId), eq(taskRelations.taskId, originalId), eq(taskRelations.kind, 'duplicate')))
  if (originalOf) {
    throw createError({ status: 400, message: `${target.ref} is itself a duplicate: mark this task as a duplicate of its original` })
  }
  await db.transaction(async (tx) => {
    await tx.delete(taskRelations).where(and(eq(taskRelations.workspaceId, workspaceId), or(
      and(eq(taskRelations.taskId, taskId), eq(taskRelations.kind, 'duplicate')),
      and(inArray(taskRelations.taskId, [taskId, originalId]), inArray(taskRelations.relatedId, [taskId, originalId]))
    )))
    await tx.insert(taskRelations).values({ workspaceId, taskId, relatedId: originalId, kind: 'duplicate' })
    await logActivity(tx, { workspaceId, actorId, entityType: 'task', entityId: taskId, action: 'marked_duplicate', data: { ref: task.ref, original: target.ref } })
  })
  if (task.status !== 'done' && task.status !== 'canceled') {
    await updateTask(db, actorId, workspaceId, taskId, { status: 'canceled' })
  }
  await addComment(db, actorId, workspaceId, taskId, `Duplicate of ${target.ref}.`)
  return listTaskRelations(db, actorId, workspaceId, taskId)
}
