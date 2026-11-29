import { and, count, desc, eq, inArray, isNotNull, isNull, lt, ne, or, sql } from 'drizzle-orm'
import { alias } from 'drizzle-orm/pg-core'
import { createError } from 'nuxt/server'
import type { Db, Tx } from '../db'
import { projects, tasks, users } from '../db/schema'
import { requireProjectRole, requireReader } from './access'
import { logActivity } from './activity'
import { queueTaskPush } from './gitlab-issues'

const parents = alias(tasks, 'parents')
const day = 24 * 3600 * 1000

function selectTrashed(db: Db | Tx, workspaceId: string, taskIds: string[]) {
  return db
    .select({
      id: tasks.id,
      projectId: tasks.projectId,
      projectKey: projects.key,
      number: tasks.number,
      title: tasks.title,
      deletedAt: tasks.deletedAt,
      parentId: tasks.parentId,
      parentDeleted: isNotNull(parents.deletedAt).mapWith(Boolean),
      parentIsSubtask: isNotNull(parents.parentId).mapWith(Boolean)
    })
    .from(tasks)
    .innerJoin(projects, and(eq(projects.id, tasks.projectId), eq(projects.workspaceId, workspaceId)))
    .leftJoin(parents, and(eq(parents.id, tasks.parentId), eq(parents.workspaceId, workspaceId)))
    .where(and(eq(tasks.workspaceId, workspaceId), isNotNull(tasks.deletedAt), inArray(tasks.id, taskIds)))
}

type TrashedRow = Awaited<ReturnType<typeof selectTrashed>>[number]

const ref = (row: Pick<TrashedRow, 'projectKey' | 'number'>) => `${row.projectKey}-${row.number}`

/** Tasks in the trash of the projects the user sees, last deleted first. A subtask deleted with its parent is counted under it. */
export async function listTrash(db: Db, actorId: string, workspaceId: string, retentionDays: number) {
  const { visible } = await requireReader(db, workspaceId, actorId, 'member')
  const subtasks = db
    .select({ parentId: tasks.parentId, deletedAt: tasks.deletedAt, n: count().as('n') })
    .from(tasks)
    .where(and(eq(tasks.workspaceId, workspaceId), isNotNull(tasks.parentId), isNotNull(tasks.deletedAt)))
    .groupBy(tasks.parentId, tasks.deletedAt)
    .as('subtasks')
  const rows = await db
    .select({
      id: tasks.id,
      projectId: tasks.projectId,
      projectKey: projects.key,
      projectName: projects.name,
      number: tasks.number,
      title: tasks.title,
      deletedAt: tasks.deletedAt,
      deletedByName: users.name,
      subtasks: sql<number>`coalesce(${subtasks.n}, 0)`.mapWith(Number)
    })
    .from(tasks)
    .innerJoin(projects, and(eq(projects.id, tasks.projectId), eq(projects.workspaceId, workspaceId)))
    .leftJoin(parents, and(eq(parents.id, tasks.parentId), eq(parents.workspaceId, workspaceId)))
    .leftJoin(users, eq(users.id, tasks.deletedById))
    .leftJoin(subtasks, and(eq(subtasks.parentId, tasks.id), eq(subtasks.deletedAt, tasks.deletedAt)))
    .where(and(
      eq(tasks.workspaceId, workspaceId),
      isNotNull(tasks.deletedAt),
      visible(tasks.projectId),
      or(isNull(parents.deletedAt), ne(parents.deletedAt, tasks.deletedAt))
    ))
    .orderBy(desc(tasks.deletedAt), desc(tasks.number))
  return rows.map(({ number, ...row }) => ({ ...row, ref: `${row.projectKey}-${number}`, purgeAt: new Date(row.deletedAt!.getTime() + retentionDays * day) }))
}

async function findTrashed(db: Db, workspaceId: string, taskIds: string[]) {
  const ids = [...new Set(taskIds)]
  const rows = await selectTrashed(db, workspaceId, ids)
  if (rows.length !== ids.length) {
    throw createError({ status: 404, message: 'Task not found in the trash' })
  }
  return rows
}

/**
 * Brings tasks back with the subtasks deleted with them, and everything they kept: labels, comments, relations, GitLab issue.
 * A subtask whose parent became a subtask meanwhile comes back on its own, since a subtask cannot have subtasks.
 */
export async function restoreTasks(db: Db, actorId: string, workspaceId: string, taskIds: string[]) {
  const found = await findTrashed(db, workspaceId, taskIds)
  for (const projectId of new Set(found.map(row => row.projectId))) {
    await requireProjectRole(db, workspaceId, projectId, actorId, 'member')
  }
  const restoring = new Set(found.map(row => row.id))
  const orphan = found.find(row => row.parentDeleted && !restoring.has(row.parentId!))
  if (orphan) {
    throw createError({ status: 409, message: `Restore the parent task of ${ref(orphan)} first` })
  }
  await db.transaction(async (tx) => {
    for (const row of found) {
      if (!row.parentDeleted && row.parentIsSubtask) {
        await tx.update(tasks).set({ parentId: null }).where(and(eq(tasks.workspaceId, workspaceId), eq(tasks.id, row.id)))
      }
      const restored = await tx
        .update(tasks)
        .set({ deletedAt: null, deletedById: null, updatedAt: new Date() })
        .where(and(eq(tasks.workspaceId, workspaceId), eq(tasks.deletedAt, row.deletedAt!), or(eq(tasks.id, row.id), eq(tasks.parentId, row.id))))
        .returning({ id: tasks.id, number: tasks.number, title: tasks.title })
      for (const task of restored) {
        await queueTaskPush(tx, workspaceId, task.id)
        await logActivity(tx, { workspaceId, actorId, entityType: 'task', entityId: task.id, action: 'restored', data: { ref: ref({ projectKey: row.projectKey, number: task.number }), title: task.title, projectId: row.projectId } })
      }
    }
  })
}

/** Each task goes with the subtasks deleted with it. A subtask deleted on its own before stays in the trash, detached. */
async function purgeRows(tx: Tx, actorId: string | null, workspaceId: string, rows: Pick<TrashedRow, 'id' | 'projectId' | 'projectKey' | 'deletedAt'>[]) {
  let purged = 0
  for (const row of rows) {
    const deleted = await tx
      .delete(tasks)
      .where(and(eq(tasks.workspaceId, workspaceId), eq(tasks.deletedAt, row.deletedAt!), or(eq(tasks.id, row.id), eq(tasks.parentId, row.id))))
      .returning({ id: tasks.id, number: tasks.number, title: tasks.title })
    for (const task of deleted) {
      await logActivity(tx, { workspaceId, actorId, entityType: 'task', entityId: task.id, action: 'purged', data: { ref: ref({ projectKey: row.projectKey, number: task.number }), title: task.title, projectId: row.projectId } })
    }
    purged += deleted.length
  }
  return purged
}

/** Deletes a task of the trash for good, with the subtasks deleted with it. Its GitLab issue stays. */
export async function purgeTask(db: Db, actorId: string, workspaceId: string, taskId: string) {
  const [row] = await findTrashed(db, workspaceId, [taskId])
  await requireProjectRole(db, workspaceId, row!.projectId, actorId, 'admin')
  await db.transaction(tx => purgeRows(tx, actorId, workspaceId, [row!]))
}

// No workspace filter: the purge job acts for no user, on every workspace.
export async function purgeTrash(db: Db, retentionDays: number) {
  const expired = await db
    .select({ id: tasks.id, workspaceId: tasks.workspaceId, projectId: tasks.projectId, projectKey: projects.key, deletedAt: tasks.deletedAt })
    .from(tasks)
    .innerJoin(projects, eq(projects.id, tasks.projectId))
    .where(lt(tasks.deletedAt, new Date(Date.now() - retentionDays * day)))
  let purged = 0
  for (const workspaceId of new Set(expired.map(row => row.workspaceId))) {
    purged += await db.transaction(tx => purgeRows(tx, null, workspaceId, expired.filter(row => row.workspaceId === workspaceId)))
  }
  return purged
}
