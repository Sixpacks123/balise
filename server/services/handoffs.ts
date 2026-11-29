import { and, eq, isNotNull, sql } from 'drizzle-orm'
import type { HandoffInput } from '#shared/schemas/tasks'
import type { Db } from '../db'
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
    .leftJoin(agents, eq(agents.userId, taskHandoffs.authorId))
    .where(and(eq(taskHandoffs.workspaceId, workspaceId), eq(taskHandoffs.taskId, taskId)))
  return handoff ?? null
}

/** Replaces the handoff of a task: whoever writes it signs it. */
export async function saveHandoff(db: Db, actorId: string, workspaceId: string, taskId: string, input: HandoffInput) {
  const task = await getTask(db, actorId, workspaceId, taskId)
  await requireProjectRole(db, workspaceId, task.projectId, actorId, 'member')
  await db.transaction(async (tx) => {
    const values = { ...input, authorId: actorId }
    await tx.insert(taskHandoffs).values({ taskId, workspaceId, ...values }).onConflictDoUpdate({ target: taskHandoffs.taskId, set: { ...values, updatedAt: sql`now()` } })
    await logActivity(tx, { workspaceId, actorId, entityType: 'task', entityId: taskId, action: 'handoff_written', data: { ref: task.ref } })
  })
  return (await getHandoff(db, actorId, workspaceId, taskId))!
}
