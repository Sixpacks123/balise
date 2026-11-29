import { and, eq, isNotNull, sql } from 'drizzle-orm'
import type { HandoffInput } from '#shared/schemas/tasks'
import type { Db, Tx } from '../db'
import { agents, taskHandoffs, users } from '../db/schema'
import { requireProjectRole } from './access'
import { logActivity } from './activity'
import { getTask } from './tasks'

/** The latest handoff of a task, or null when nobody left one. */
export async function getHandoff(db: Db, actorId: string, workspaceId: string, taskId: string) {
  await getTask(db, actorId, workspaceId, taskId)
  const [handoff] = await db
    .select({
      done: taskHandoffs.done,
      files: taskHandoffs.files,
      remaining: taskHandoffs.remaining,
      risks: taskHandoffs.risks,
      authorId: taskHandoffs.authorId,
      authorName: users.name,
      authorIsAgent: isNotNull(agents.userId).mapWith(Boolean),
      updatedAt: taskHandoffs.updatedAt
    })
    .from(taskHandoffs)
    .leftJoin(users, eq(users.id, taskHandoffs.authorId))
    .leftJoin(agents, and(eq(agents.workspaceId, workspaceId), eq(agents.userId, taskHandoffs.authorId)))
    .where(and(eq(taskHandoffs.workspaceId, workspaceId), eq(taskHandoffs.taskId, taskId)))
  return handoff ?? null
}

/** Replaces the handoff of a task: whoever writes it signs it. */
export async function saveHandoff(db: Db, actorId: string, workspaceId: string, taskId: string, input: HandoffInput) {
  const task = await getTask(db, actorId, workspaceId, taskId)
  await requireProjectRole(db, workspaceId, task.projectId, actorId, 'member')
  await db.transaction(tx => writeHandoff(tx, actorId, workspaceId, task, input))
  return (await getHandoff(db, actorId, workspaceId, taskId))!
}

/** Writes a handoff whose rights the caller has checked, in the caller's transaction. */
export async function writeHandoff(tx: Tx, actorId: string, workspaceId: string, task: { id: string, ref: string }, input: HandoffInput) {
  const values = { ...input, authorId: actorId }
  await tx.insert(taskHandoffs).values({ taskId: task.id, workspaceId, ...values }).onConflictDoUpdate({ target: taskHandoffs.taskId, set: { ...values, updatedAt: sql`now()` } })
  await logActivity(tx, { workspaceId, actorId, entityType: 'task', entityId: task.id, action: 'handoff_written', data: { ref: task.ref } })
}
