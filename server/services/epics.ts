import { and, asc, count, eq, isNotNull, ne } from 'drizzle-orm'
import { createError } from 'nuxt/server'
import type { Db } from '../db'
import { epics, projects, tasks } from '../db/schema'
import type { CreateEpicInput, UpdateEpicInput } from '#shared/schemas/epics'
import { requireReader, requireRole, type ProjectScope } from './access'
import { logActivity } from './activity'

const columns = {
  id: epics.id,
  parentId: epics.parentId,
  title: epics.title,
  description: epics.description,
  status: epics.status,
  createdAt: epics.createdAt,
  updatedAt: epics.updatedAt
}

type EpicRow = { [K in keyof typeof columns]: typeof epics.$inferSelect[K] }

/** Epics span every project of the workspace: guests, limited to some projects, do not see them. */
async function requireEpicReader(db: Db, workspaceId: string, actorId: string) {
  const reader = await requireReader(db, workspaceId, actorId)
  if (reader.role === 'guest') {
    throw createError({ status: 403, message: 'Guests cannot read epics' })
  }
  return reader
}

function descendants(all: EpicRow[], id: string): string[] {
  const children = all.filter(epic => epic.parentId === id).map(epic => epic.id)
  return [...children, ...children.flatMap(child => descendants(all, child))]
}

async function epicsWithProgress(db: Db, workspaceId: string, visible: ProjectScope) {
  const [all, counts] = await Promise.all([
    db.select(columns).from(epics).where(eq(epics.workspaceId, workspaceId)).orderBy(asc(epics.createdAt)),
    db
      .select({ epicId: tasks.epicId, status: tasks.status, n: count() })
      .from(tasks)
      .where(and(eq(tasks.workspaceId, workspaceId), isNotNull(tasks.epicId), ne(tasks.status, 'canceled'), visible(tasks.projectId)))
      .groupBy(tasks.epicId, tasks.status)
  ])
  return all.map((epic) => {
    const ids = new Set([epic.id, ...descendants(all, epic.id)])
    const own = counts.filter(row => ids.has(row.epicId!))
    return {
      ...epic,
      children: all.filter(child => child.parentId === epic.id).length,
      progress: {
        total: own.reduce((sum, row) => sum + row.n, 0),
        done: own.filter(row => row.status === 'done').reduce((sum, row) => sum + row.n, 0)
      }
    }
  })
}

export async function listEpics(db: Db, actorId: string, workspaceId: string) {
  const { visible } = await requireEpicReader(db, workspaceId, actorId)
  return epicsWithProgress(db, workspaceId, visible)
}

export async function getEpic(db: Db, actorId: string, workspaceId: string, epicId: string) {
  const { visible } = await requireEpicReader(db, workspaceId, actorId)
  const epic = (await epicsWithProgress(db, workspaceId, visible)).find(row => row.id === epicId)
  if (!epic) {
    throw createError({ status: 404, message: 'Epic not found' })
  }
  const epicTasks = await db
    .select({ id: tasks.id, projectKey: projects.key, number: tasks.number, title: tasks.title, status: tasks.status, assigneeId: tasks.assigneeId })
    .from(tasks)
    .innerJoin(projects, eq(projects.id, tasks.projectId))
    .where(and(eq(tasks.workspaceId, workspaceId), eq(tasks.epicId, epicId), visible(tasks.projectId)))
    .orderBy(asc(projects.key), asc(tasks.number))
  return { ...epic, tasks: epicTasks.map(({ projectKey, number, ...task }) => ({ ...task, projectKey, ref: `${projectKey}-${number}` })) }
}

async function assertParent(db: Db, workspaceId: string, parentId: string | null | undefined, epicId?: string) {
  if (!parentId) {
    return
  }
  const all = await db.select(columns).from(epics).where(eq(epics.workspaceId, workspaceId))
  if (!all.some(epic => epic.id === parentId)) {
    throw createError({ status: 400, message: 'Unknown parent epic' })
  }
  if (epicId && (parentId === epicId || descendants(all, epicId).includes(parentId))) {
    throw createError({ status: 400, message: 'An epic cannot be inside itself' })
  }
}

export async function createEpic(db: Db, actorId: string, workspaceId: string, input: CreateEpicInput) {
  await requireRole(db, workspaceId, actorId, 'member')
  await assertParent(db, workspaceId, input.parentId)
  return db.transaction(async (tx) => {
    const [row] = await tx.insert(epics).values({ ...input, workspaceId, createdById: actorId }).returning(columns)
    await logActivity(tx, { workspaceId, actorId, entityType: 'epic', entityId: row!.id, action: 'created', data: { title: row!.title } })
    return row!
  })
}

export async function updateEpic(db: Db, actorId: string, workspaceId: string, epicId: string, input: UpdateEpicInput) {
  await requireRole(db, workspaceId, actorId, 'member')
  await assertParent(db, workspaceId, input.parentId, epicId)
  return db.transaction(async (tx) => {
    const [row] = await tx
      .update(epics)
      .set({ ...input, updatedAt: new Date() })
      .where(and(eq(epics.workspaceId, workspaceId), eq(epics.id, epicId)))
      .returning(columns)
    if (!row) {
      throw createError({ status: 404, message: 'Epic not found' })
    }
    await logActivity(tx, { workspaceId, actorId, entityType: 'epic', entityId: epicId, action: 'updated', data: { title: row.title, fields: Object.keys(input) } })
    return row
  })
}

/** Sub-epics move up to the top level and tasks leave the epic. */
export async function deleteEpic(db: Db, actorId: string, workspaceId: string, epicId: string) {
  await requireRole(db, workspaceId, actorId, 'admin')
  await db.transaction(async (tx) => {
    const [row] = await tx.delete(epics).where(and(eq(epics.workspaceId, workspaceId), eq(epics.id, epicId))).returning({ title: epics.title })
    if (!row) {
      throw createError({ status: 404, message: 'Epic not found' })
    }
    await logActivity(tx, { workspaceId, actorId, entityType: 'epic', entityId: epicId, action: 'deleted', data: { title: row.title } })
  })
}
