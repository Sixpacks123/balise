import { and, eq, notInArray } from 'drizzle-orm'
import { createError } from 'nuxt/server'
import type { Db } from '../db'
import { focusedTasks, projects, tasks } from '../db/schema'
import { requireReader } from './access'
import { publishPersonalEvent } from './activity'
import { getTask } from './tasks'

function own(workspaceId: string, userId: string) {
  return and(eq(focusedTasks.workspaceId, workspaceId), eq(focusedTasks.userId, userId))
}

/**
 * The task `personId` works on now, read by the actor: an agent reads its owner's focus.
 * A finished task, or one the person or the actor cannot see, is out of focus.
 */
export async function getFocus(db: Db, actorId: string, workspaceId: string, personId = actorId) {
  const readers = await Promise.all([...new Set([actorId, personId])].map(userId => requireReader(db, workspaceId, userId)))
  const [row] = await db
    .select({
      taskId: tasks.id,
      projectId: tasks.projectId,
      projectKey: projects.key,
      number: tasks.number,
      title: tasks.title,
      status: tasks.status,
      startedAt: focusedTasks.startedAt
    })
    .from(focusedTasks)
    .innerJoin(tasks, eq(tasks.id, focusedTasks.taskId))
    .innerJoin(projects, eq(projects.id, tasks.projectId))
    .where(and(
      own(workspaceId, personId),
      eq(tasks.workspaceId, workspaceId),
      notInArray(tasks.status, ['done', 'canceled']),
      ...readers.map(({ visible }) => visible(tasks.projectId))
    ))
  if (!row) {
    return null
  }
  const { projectKey, number, ...focus } = row
  return { ...focus, ref: `${projectKey}-${number}` }
}

/** Replaces the actor's focus: one task at a time. */
export async function setFocus(db: Db, actorId: string, workspaceId: string, taskId: string) {
  const task = await getTask(db, actorId, workspaceId, taskId)
  if (task.status === 'done' || task.status === 'canceled') {
    throw createError({ status: 400, message: 'A finished task cannot be in focus' })
  }
  await db.transaction(async (tx) => {
    const startedAt = new Date()
    await tx.insert(focusedTasks).values({ workspaceId, userId: actorId, taskId, startedAt })
      .onConflictDoUpdate({ target: [focusedTasks.workspaceId, focusedTasks.userId], set: { taskId, startedAt } })
    await publishPersonalEvent(tx, workspaceId, 'focus', actorId, 'updated')
  })
  return getFocus(db, actorId, workspaceId)
}

export async function clearFocus(db: Db, actorId: string, workspaceId: string) {
  await requireReader(db, workspaceId, actorId)
  await db.transaction(async (tx) => {
    await tx.delete(focusedTasks).where(own(workspaceId, actorId))
    await publishPersonalEvent(tx, workspaceId, 'focus', actorId, 'deleted')
  })
}
