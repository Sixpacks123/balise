import { and, asc, count, eq, inArray, ne, type SQL } from 'drizzle-orm'
import { createError } from 'nuxt/server'
import type {
  CreateCycleInput, CreateMilestoneInput, CreateReleaseInput, CreateSavedFilterInput, UpdateCycleInput, UpdateMilestoneInput, UpdateReleaseInput
} from '#shared/schemas/planning'
import type { Db } from '../db'
import { cycles, milestones, projects, releases, savedFilters, taskReleases, tasks } from '../db/schema'
import { requireReader, requireRole, type ProjectScope } from './access'
import { logActivity } from './activity'

type Progress = { total: number, done: number }

async function assertProject(db: Db, workspaceId: string, projectId: string, visible?: ProjectScope) {
  const [project] = await db.select({ id: projects.id }).from(projects).where(and(eq(projects.workspaceId, workspaceId), eq(projects.id, projectId), visible?.(projects.id)))
  if (!project) {
    throw createError({ status: 404, message: 'Project not found' })
  }
}

async function progressBy(db: Db, workspaceId: string, column: typeof tasks.milestoneId | typeof tasks.cycleId, ids: string[]) {
  if (!ids.length) {
    return new Map<string, Progress>()
  }
  const rows = await db
    .select({ id: column, status: tasks.status, n: count() })
    .from(tasks)
    .where(and(eq(tasks.workspaceId, workspaceId), inArray(column, ids), ne(tasks.status, 'canceled')))
    .groupBy(column, tasks.status)
  return toProgress(rows)
}

function toProgress(rows: { id: string | null, status: string, n: number }[]) {
  const progress = new Map<string, Progress>()
  for (const row of rows) {
    const entry = progress.get(row.id!) ?? { total: 0, done: 0 }
    entry.total += row.n
    entry.done += row.status === 'done' ? row.n : 0
    progress.set(row.id!, entry)
  }
  return progress
}

function withProgress<T extends { id: string }>(rows: T[], progress: Map<string, Progress>) {
  return rows.map(row => ({ ...row, progress: progress.get(row.id) ?? { total: 0, done: 0 } }))
}

function projectFilter(table: typeof milestones | typeof cycles | typeof releases, workspaceId: string, visible: ProjectScope, projectId?: string): SQL {
  return and(eq(table.workspaceId, workspaceId), visible(table.projectId), projectId ? eq(table.projectId, projectId) : undefined)!
}

function notFound(name: string): never {
  throw createError({ status: 404, message: `${name} not found` })
}

const milestoneColumns = { id: milestones.id, projectId: milestones.projectId, name: milestones.name, description: milestones.description, targetDate: milestones.targetDate, closedAt: milestones.closedAt }

export async function listMilestones(db: Db, actorId: string, workspaceId: string, projectId?: string) {
  const { visible } = await requireReader(db, workspaceId, actorId)
  const rows = await db.select(milestoneColumns).from(milestones).where(projectFilter(milestones, workspaceId, visible, projectId)).orderBy(asc(milestones.targetDate), asc(milestones.name))
  return withProgress(rows, await progressBy(db, workspaceId, tasks.milestoneId, rows.map(r => r.id)))
}

export async function createMilestone(db: Db, actorId: string, workspaceId: string, input: CreateMilestoneInput) {
  await requireRole(db, workspaceId, actorId, 'member')
  await assertProject(db, workspaceId, input.projectId)
  return db.transaction(async (tx) => {
    const [row] = await tx.insert(milestones).values({ workspaceId, ...input }).returning(milestoneColumns)
    await logActivity(tx, { workspaceId, actorId, entityType: 'milestone', entityId: row!.id, action: 'created', data: { name: row!.name } })
    return row!
  })
}

export async function updateMilestone(db: Db, actorId: string, workspaceId: string, id: string, input: UpdateMilestoneInput) {
  await requireRole(db, workspaceId, actorId, 'member')
  const { closed, ...fields } = input
  return db.transaction(async (tx) => {
    const [row] = await tx
      .update(milestones)
      .set({ ...fields, ...(closed === undefined ? {} : { closedAt: closed ? new Date() : null }) })
      .where(and(eq(milestones.workspaceId, workspaceId), eq(milestones.id, id)))
      .returning(milestoneColumns)
    if (!row) {
      notFound('Milestone')
    }
    await logActivity(tx, { workspaceId, actorId, entityType: 'milestone', entityId: id, action: closed === true ? 'closed' : 'updated', data: { name: row.name } })
    return row
  })
}

export async function deleteMilestone(db: Db, actorId: string, workspaceId: string, id: string) {
  await requireRole(db, workspaceId, actorId, 'admin')
  await db.transaction(async (tx) => {
    const [row] = await tx.delete(milestones).where(and(eq(milestones.workspaceId, workspaceId), eq(milestones.id, id))).returning({ name: milestones.name })
    if (!row) {
      notFound('Milestone')
    }
    await logActivity(tx, { workspaceId, actorId, entityType: 'milestone', entityId: id, action: 'deleted', data: { name: row.name } })
  })
}

const cycleColumns = { id: cycles.id, projectId: cycles.projectId, name: cycles.name, startDate: cycles.startDate, endDate: cycles.endDate }

export async function listCycles(db: Db, actorId: string, workspaceId: string, projectId?: string) {
  const { visible } = await requireReader(db, workspaceId, actorId)
  const rows = await db.select(cycleColumns).from(cycles).where(projectFilter(cycles, workspaceId, visible, projectId)).orderBy(asc(cycles.startDate))
  return withProgress(rows, await progressBy(db, workspaceId, tasks.cycleId, rows.map(r => r.id)))
}

export async function createCycle(db: Db, actorId: string, workspaceId: string, input: CreateCycleInput) {
  await requireRole(db, workspaceId, actorId, 'member')
  await assertProject(db, workspaceId, input.projectId)
  return db.transaction(async (tx) => {
    const [row] = await tx.insert(cycles).values({ workspaceId, ...input }).returning(cycleColumns)
    await logActivity(tx, { workspaceId, actorId, entityType: 'cycle', entityId: row!.id, action: 'created', data: { name: row!.name } })
    return row!
  })
}

export async function updateCycle(db: Db, actorId: string, workspaceId: string, id: string, input: UpdateCycleInput) {
  await requireRole(db, workspaceId, actorId, 'member')
  return db.transaction(async (tx) => {
    const [row] = await tx.update(cycles).set(input).where(and(eq(cycles.workspaceId, workspaceId), eq(cycles.id, id))).returning(cycleColumns)
    if (!row) {
      notFound('Cycle')
    }
    if (row.startDate > row.endDate) {
      throw createError({ status: 400, message: 'A cycle ends after it starts' })
    }
    await logActivity(tx, { workspaceId, actorId, entityType: 'cycle', entityId: id, action: 'updated', data: { name: row.name } })
    return row
  })
}

export async function deleteCycle(db: Db, actorId: string, workspaceId: string, id: string) {
  await requireRole(db, workspaceId, actorId, 'admin')
  await db.transaction(async (tx) => {
    const [row] = await tx.delete(cycles).where(and(eq(cycles.workspaceId, workspaceId), eq(cycles.id, id))).returning({ name: cycles.name })
    if (!row) {
      notFound('Cycle')
    }
    await logActivity(tx, { workspaceId, actorId, entityType: 'cycle', entityId: id, action: 'deleted', data: { name: row.name } })
  })
}

const releaseColumns = { id: releases.id, projectId: releases.projectId, name: releases.name, description: releases.description, targetDate: releases.targetDate, releasedAt: releases.releasedAt }

export async function listReleases(db: Db, actorId: string, workspaceId: string, projectId?: string) {
  const { visible } = await requireReader(db, workspaceId, actorId)
  const rows = await db.select(releaseColumns).from(releases).where(projectFilter(releases, workspaceId, visible, projectId)).orderBy(asc(releases.targetDate), asc(releases.name))
  const ids = rows.map(r => r.id)
  const counts = ids.length
    ? await db
        .select({ id: taskReleases.releaseId, status: tasks.status, n: count() })
        .from(taskReleases)
        .innerJoin(tasks, and(eq(tasks.id, taskReleases.taskId), eq(tasks.workspaceId, workspaceId)))
        .where(and(eq(taskReleases.workspaceId, workspaceId), inArray(taskReleases.releaseId, ids), ne(tasks.status, 'canceled')))
        .groupBy(taskReleases.releaseId, tasks.status)
    : []
  return withProgress(rows, toProgress(counts))
}

export async function createRelease(db: Db, actorId: string, workspaceId: string, input: CreateReleaseInput) {
  await requireRole(db, workspaceId, actorId, 'member')
  await assertProject(db, workspaceId, input.projectId)
  return db.transaction(async (tx) => {
    const [row] = await tx.insert(releases).values({ workspaceId, ...input }).returning(releaseColumns)
    await logActivity(tx, { workspaceId, actorId, entityType: 'release', entityId: row!.id, action: 'created', data: { name: row!.name } })
    return row!
  })
}

export async function updateRelease(db: Db, actorId: string, workspaceId: string, id: string, input: UpdateReleaseInput) {
  await requireRole(db, workspaceId, actorId, 'member')
  const { released, ...fields } = input
  return db.transaction(async (tx) => {
    const [row] = await tx
      .update(releases)
      .set({ ...fields, ...(released === undefined ? {} : { releasedAt: released ? new Date() : null }) })
      .where(and(eq(releases.workspaceId, workspaceId), eq(releases.id, id)))
      .returning(releaseColumns)
    if (!row) {
      notFound('Release')
    }
    await logActivity(tx, { workspaceId, actorId, entityType: 'release', entityId: id, action: released === true ? 'released' : 'updated', data: { name: row.name } })
    return row
  })
}

export async function deleteRelease(db: Db, actorId: string, workspaceId: string, id: string) {
  await requireRole(db, workspaceId, actorId, 'admin')
  await db.transaction(async (tx) => {
    const [row] = await tx.delete(releases).where(and(eq(releases.workspaceId, workspaceId), eq(releases.id, id))).returning({ name: releases.name })
    if (!row) {
      notFound('Release')
    }
    await logActivity(tx, { workspaceId, actorId, entityType: 'release', entityId: id, action: 'deleted', data: { name: row.name } })
  })
}

const filterColumns = { id: savedFilters.id, projectId: savedFilters.projectId, name: savedFilters.name, filter: savedFilters.filter }

export async function listSavedFilters(db: Db, actorId: string, workspaceId: string, projectId: string) {
  await requireRole(db, workspaceId, actorId, 'viewer')
  return db
    .select(filterColumns)
    .from(savedFilters)
    .where(and(eq(savedFilters.workspaceId, workspaceId), eq(savedFilters.userId, actorId), eq(savedFilters.projectId, projectId)))
    .orderBy(asc(savedFilters.name))
}

export async function createSavedFilter(db: Db, actorId: string, workspaceId: string, input: CreateSavedFilterInput) {
  const { visible } = await requireReader(db, workspaceId, actorId)
  await assertProject(db, workspaceId, input.projectId, visible)
  const [row] = await db.insert(savedFilters).values({ workspaceId, userId: actorId, ...input }).returning(filterColumns)
  return row!
}

export async function deleteSavedFilter(db: Db, actorId: string, workspaceId: string, id: string) {
  await requireRole(db, workspaceId, actorId, 'viewer')
  const [row] = await db
    .delete(savedFilters)
    .where(and(eq(savedFilters.workspaceId, workspaceId), eq(savedFilters.userId, actorId), eq(savedFilters.id, id)))
    .returning({ id: savedFilters.id })
  if (!row) {
    notFound('Filter')
  }
}
