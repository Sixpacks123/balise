import { and, asc, count, eq, inArray, isNotNull, ne } from 'drizzle-orm'
import { createError } from 'nuxt/server'
import type { Db } from '../db'
import { epicLabels, epics, labels, projects, tasks } from '../db/schema'
import type { CreateEpicInput, UpdateEpicInput } from '#shared/schemas/epics'
import { requireProjectRole, requireReader, type ProjectScope, type Role } from './access'
import { logActivity } from './activity'

const columns = {
  id: epics.id,
  projectId: epics.projectId,
  parentId: epics.parentId,
  title: epics.title,
  description: epics.description,
  status: epics.status,
  createdAt: epics.createdAt,
  updatedAt: epics.updatedAt
}

type EpicRow = { [K in keyof typeof columns]: typeof epics.$inferSelect[K] }

function descendants(all: EpicRow[], id: string): string[] {
  const children = all.filter(epic => epic.parentId === id).map(epic => epic.id)
  return [...children, ...children.flatMap(child => descendants(all, child))]
}

async function epicsWithProgress(db: Db, workspaceId: string, visible: ProjectScope, projectId?: string) {
  const [all, counts, labelLinks] = await Promise.all([
    db.select(columns).from(epics)
      .where(and(eq(epics.workspaceId, workspaceId), visible(epics.projectId), projectId ? eq(epics.projectId, projectId) : undefined))
      .orderBy(asc(epics.createdAt)),
    db
      .select({ epicId: tasks.epicId, status: tasks.status, n: count() })
      .from(tasks)
      .where(and(eq(tasks.workspaceId, workspaceId), isNotNull(tasks.epicId), ne(tasks.status, 'canceled'), visible(tasks.projectId)))
      .groupBy(tasks.epicId, tasks.status),
    db.select({ epicId: epicLabels.epicId, labelId: epicLabels.labelId }).from(epicLabels).where(eq(epicLabels.workspaceId, workspaceId))
  ])
  return all.map((epic) => {
    const ids = new Set([epic.id, ...descendants(all, epic.id)])
    const own = counts.filter(row => ids.has(row.epicId!))
    return {
      ...epic,
      labelIds: labelLinks.filter(link => link.epicId === epic.id).map(link => link.labelId),
      children: all.filter(child => child.parentId === epic.id).length,
      progress: {
        total: own.reduce((sum, row) => sum + row.n, 0),
        done: own.filter(row => row.status === 'done').reduce((sum, row) => sum + row.n, 0)
      }
    }
  })
}

export async function listEpics(db: Db, actorId: string, workspaceId: string, projectId?: string) {
  const { visible } = await requireReader(db, workspaceId, actorId)
  return epicsWithProgress(db, workspaceId, visible, projectId)
}

export async function getEpic(db: Db, actorId: string, workspaceId: string, epicId: string) {
  const { visible } = await requireReader(db, workspaceId, actorId)
  const [row] = await db.select({ projectId: epics.projectId }).from(epics).where(and(eq(epics.workspaceId, workspaceId), eq(epics.id, epicId), visible(epics.projectId)))
  const epic = row && (await epicsWithProgress(db, workspaceId, visible, row.projectId)).find(item => item.id === epicId)
  if (!epic) {
    throw createError({ status: 404, message: 'Epic not found' })
  }
  const epicTasks = await db
    .select({ id: tasks.id, projectKey: projects.key, number: tasks.number, title: tasks.title, status: tasks.status, assigneeId: tasks.assigneeId })
    .from(tasks)
    .innerJoin(projects, eq(projects.id, tasks.projectId))
    .where(and(eq(tasks.workspaceId, workspaceId), eq(tasks.epicId, epicId)))
    .orderBy(asc(projects.key), asc(tasks.number))
  return { ...epic, tasks: epicTasks.map(({ projectKey, number, ...task }) => ({ ...task, projectKey, ref: `${projectKey}-${number}` })) }
}

/** A sub-epic stays in the project of its parent. */
async function assertParent(db: Db, workspaceId: string, projectId: string, parentId: string | null | undefined, epicId?: string) {
  if (!parentId) {
    return
  }
  const all = await db.select(columns).from(epics).where(and(eq(epics.workspaceId, workspaceId), eq(epics.projectId, projectId)))
  if (!all.some(epic => epic.id === parentId)) {
    throw createError({ status: 400, message: 'Unknown parent epic' })
  }
  if (epicId && (parentId === epicId || descendants(all, epicId).includes(parentId))) {
    throw createError({ status: 400, message: 'An epic cannot be inside itself' })
  }
}

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0]

async function assertLabels(db: Db, workspaceId: string, labelIds: string[] | undefined) {
  const ids = [...new Set(labelIds ?? [])]
  if (!ids.length) {
    return
  }
  const found = await db.select({ id: labels.id }).from(labels).where(and(eq(labels.workspaceId, workspaceId), inArray(labels.id, ids)))
  if (found.length !== ids.length) {
    throw createError({ status: 400, message: 'Unknown label' })
  }
}

async function setLabels(tx: Tx, workspaceId: string, epicId: string, labelIds: string[]) {
  await tx.delete(epicLabels).where(and(eq(epicLabels.workspaceId, workspaceId), eq(epicLabels.epicId, epicId)))
  const ids = [...new Set(labelIds)]
  if (ids.length) {
    await tx.insert(epicLabels).values(ids.map(labelId => ({ workspaceId, epicId, labelId })))
  }
}

/** Role on the project of an epic, which answers 404 when the actor cannot see it. */
async function requireOnEpic(db: Db, actorId: string, workspaceId: string, epicId: string, minimum: Role) {
  const { visible } = await requireReader(db, workspaceId, actorId)
  const [row] = await db.select({ projectId: epics.projectId }).from(epics).where(and(eq(epics.workspaceId, workspaceId), eq(epics.id, epicId), visible(epics.projectId)))
  if (!row) {
    throw createError({ status: 404, message: 'Epic not found' })
  }
  await requireProjectRole(db, workspaceId, row.projectId, actorId, minimum)
  return row.projectId
}

export async function createEpic(db: Db, actorId: string, workspaceId: string, input: CreateEpicInput) {
  await requireProjectRole(db, workspaceId, input.projectId, actorId, 'member')
  await assertParent(db, workspaceId, input.projectId, input.parentId)
  await assertLabels(db, workspaceId, input.labelIds)
  const { labelIds, ...fields } = input
  return db.transaction(async (tx) => {
    const [row] = await tx.insert(epics).values({ ...fields, workspaceId, createdById: actorId }).returning(columns)
    await setLabels(tx, workspaceId, row!.id, labelIds)
    await logActivity(tx, { workspaceId, actorId, entityType: 'epic', entityId: row!.id, action: 'created', data: { title: row!.title } })
    return { ...row!, labelIds: [...new Set(labelIds)] }
  })
}

export async function updateEpic(db: Db, actorId: string, workspaceId: string, epicId: string, input: UpdateEpicInput) {
  const projectId = await requireOnEpic(db, actorId, workspaceId, epicId, 'member')
  await assertParent(db, workspaceId, projectId, input.parentId, epicId)
  await assertLabels(db, workspaceId, input.labelIds)
  const { labelIds, ...fields } = input
  return db.transaction(async (tx) => {
    const [row] = await tx
      .update(epics)
      .set({ ...fields, updatedAt: new Date() })
      .where(and(eq(epics.workspaceId, workspaceId), eq(epics.id, epicId)))
      .returning(columns)
    if (!row) {
      throw createError({ status: 404, message: 'Epic not found' })
    }
    if (labelIds) {
      await setLabels(tx, workspaceId, epicId, labelIds)
    }
    await logActivity(tx, { workspaceId, actorId, entityType: 'epic', entityId: epicId, action: 'updated', data: { title: row.title, fields: Object.keys(input) } })
    return row
  })
}

/** Sub-epics move up to the top level and tasks leave the epic. */
export async function deleteEpic(db: Db, actorId: string, workspaceId: string, epicId: string) {
  await requireOnEpic(db, actorId, workspaceId, epicId, 'admin')
  await db.transaction(async (tx) => {
    const [row] = await tx.delete(epics).where(and(eq(epics.workspaceId, workspaceId), eq(epics.id, epicId))).returning({ title: epics.title })
    if (!row) {
      throw createError({ status: 404, message: 'Epic not found' })
    }
    await logActivity(tx, { workspaceId, actorId, entityType: 'epic', entityId: epicId, action: 'deleted', data: { title: row.title } })
  })
}
