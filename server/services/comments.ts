import { and, asc, eq, isNotNull, type SQL } from 'drizzle-orm'
import { createError } from 'nuxt/server'
import type { Db, Tx } from '../db'
import { agents, comments, users } from '../db/schema'
import { hasRole, requireProjectRole } from './access'
import { logActivity } from './activity'
import { queueTaskPush } from './gitlab-issues'
import { getTask } from './tasks'

const columns = {
  id: comments.id,
  taskId: comments.taskId,
  authorId: comments.authorId,
  authorName: users.name,
  authorIsAgent: isNotNull(agents.userId).mapWith(Boolean),
  body: comments.body,
  createdAt: comments.createdAt,
  updatedAt: comments.updatedAt
}

function selectComments(db: Db, workspaceId: string, where: SQL) {
  return db.select(columns).from(comments).leftJoin(users, eq(users.id, comments.authorId)).leftJoin(agents, eq(agents.userId, comments.authorId)).where(and(eq(comments.workspaceId, workspaceId), where))
}

async function findComment(db: Db, workspaceId: string, taskId: string, commentId: string) {
  const [comment] = await db
    .select({ id: comments.id, authorId: comments.authorId })
    .from(comments)
    .where(and(eq(comments.workspaceId, workspaceId), eq(comments.taskId, taskId), eq(comments.id, commentId)))
  if (!comment) {
    throw createError({ status: 404, message: 'Comment not found' })
  }
  return comment
}

export async function listComments(db: Db, actorId: string, workspaceId: string, taskId: string) {
  await getTask(db, actorId, workspaceId, taskId)
  return selectComments(db, workspaceId, eq(comments.taskId, taskId)).orderBy(asc(comments.createdAt))
}

export async function addComment(db: Db, actorId: string, workspaceId: string, taskId: string, body: string) {
  const task = await getTask(db, actorId, workspaceId, taskId)
  await requireProjectRole(db, workspaceId, task.projectId, actorId, 'guest')
  const id = await db.transaction(tx => insertComment(tx, actorId, workspaceId, task, body))
  const [comment] = await selectComments(db, workspaceId, eq(comments.id, id))
  return comment!
}

/** Writes a comment whose rights the caller has checked, in the caller's transaction. */
export async function insertComment(tx: Tx, actorId: string, workspaceId: string, task: { id: string, ref: string }, body: string) {
  const [row] = await tx.insert(comments).values({ workspaceId, taskId: task.id, authorId: actorId, body }).returning({ id: comments.id })
  await logActivity(tx, { workspaceId, actorId, entityType: 'comment', entityId: row!.id, action: 'created', data: { taskId: task.id, ref: task.ref } })
  await queueTaskPush(tx, workspaceId, task.id)
  return row!.id
}

export async function updateComment(db: Db, actorId: string, workspaceId: string, taskId: string, commentId: string, body: string) {
  const task = await getTask(db, actorId, workspaceId, taskId)
  await requireProjectRole(db, workspaceId, task.projectId, actorId, 'guest')
  const comment = await findComment(db, workspaceId, taskId, commentId)
  if (comment.authorId !== actorId) {
    throw createError({ status: 403, message: 'Only the author can edit a comment' })
  }
  await db.transaction(async (tx) => {
    await tx.update(comments).set({ body, updatedAt: new Date() }).where(and(eq(comments.workspaceId, workspaceId), eq(comments.id, commentId)))
    await logActivity(tx, { workspaceId, actorId, entityType: 'comment', entityId: commentId, action: 'updated', data: { taskId } })
    await queueTaskPush(tx, workspaceId, taskId)
  })
  const [updated] = await selectComments(db, workspaceId, eq(comments.id, commentId))
  return updated!
}

export async function deleteComment(db: Db, actorId: string, workspaceId: string, taskId: string, commentId: string) {
  const task = await getTask(db, actorId, workspaceId, taskId)
  const role = await requireProjectRole(db, workspaceId, task.projectId, actorId, 'guest')
  const comment = await findComment(db, workspaceId, taskId, commentId)
  if (comment.authorId !== actorId && !hasRole(role, 'admin')) {
    throw createError({ status: 403, message: 'Only the author or an admin can delete a comment' })
  }
  await db.transaction(async (tx) => {
    await tx.delete(comments).where(and(eq(comments.workspaceId, workspaceId), eq(comments.id, commentId)))
    await logActivity(tx, { workspaceId, actorId, entityType: 'comment', entityId: commentId, action: 'deleted', data: { taskId } })
    await queueTaskPush(tx, workspaceId, taskId)
  })
}
