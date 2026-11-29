import { and, asc, count, eq, inArray, isNull, max, ne, or, sql, type SQL } from 'drizzle-orm'
import { createError } from 'nuxt/server'
import type {
  CreateCycleInput, CreateMilestoneInput, CreateReleaseInput, CreateSavedFilterInput, UpdateCycleInput, UpdateMilestoneInput, UpdateReleaseInput,
  UpdateSavedFilterInput, ViewFilter, ViewScope
} from '#shared/schemas/planning'
import { viewFilterSchema, viewSortSchema } from '#shared/schemas/planning'
import { tableLayoutSchema } from '#shared/schemas/layouts'
import type { Db, Tx } from '../db'
import { activityLog, cycles, milestones, projects, releases, savedFilters, taskReleases, tasks, users } from '../db/schema'
import { getProjectRoles, hasRole, requireProjectRole, requireReader, requireRole, type ProjectScope, type Role } from './access'
import { logActivity, publishPersonalEvent } from './activity'
import { requireModule } from './projects'
import { gitlabReleaseLinks } from './gitlab-releases'

type Progress = { total: number, done: number }

/** Role check on a project, or on the workspace for shared cycles. */
async function requireOn(db: Db, actorId: string, workspaceId: string, projectId: string | null | undefined, minimum: Role) {
  return projectId ? requireProjectRole(db, workspaceId, projectId, actorId, minimum) : requireRole(db, workspaceId, actorId, minimum)
}

async function requireOnEntity(db: Db, actorId: string, workspaceId: string, table: typeof milestones | typeof cycles | typeof releases, id: string, minimum: Role) {
  await requireRole(db, workspaceId, actorId, 'viewer')
  const [row] = await db.select({ projectId: table.projectId }).from(table).where(and(eq(table.workspaceId, workspaceId), eq(table.id, id)))
  if (!row) {
    throw createError({ status: 404, message: 'Not found' })
  }
  await requireOn(db, actorId, workspaceId, row.projectId, minimum)
}

async function assertProject(db: Db, workspaceId: string, projectId: string, visible?: ProjectScope) {
  const [project] = await db.select({ id: projects.id }).from(projects).where(and(eq(projects.workspaceId, workspaceId), eq(projects.id, projectId), visible?.(projects.id)))
  if (!project) {
    throw createError({ status: 404, message: 'Project not found' })
  }
}

async function progressBy(db: Db, workspaceId: string, column: typeof tasks.milestoneId | typeof tasks.cycleId, ids: string[], visible: ProjectScope) {
  if (!ids.length) {
    return new Map<string, Progress>()
  }
  const rows = await db
    .select({ id: column, status: tasks.status, n: count() })
    .from(tasks)
    .where(and(eq(tasks.workspaceId, workspaceId), inArray(column, ids), ne(tasks.status, 'canceled'), visible(tasks.projectId)))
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

export type Health = 'on_track' | 'needs_attention' | 'at_risk'

/**
 * Compares the share of tasks done with the share of time gone between creation and target date.
 * Late with tasks left is at risk. Nothing to say without a target date, without tasks, or once finished.
 */
export function healthOf(item: { createdAt: Date, targetDate: string | null, finished: boolean, progress: Progress }, now = new Date()): Health | null {
  if (item.finished || !item.targetDate || !item.progress.total || item.progress.done === item.progress.total) {
    return null
  }
  const end = new Date(`${item.targetDate}T23:59:59`).getTime()
  if (now.getTime() > end) {
    return 'at_risk'
  }
  const elapsed = Math.min(1, Math.max(0, (now.getTime() - item.createdAt.getTime()) / Math.max(1, end - item.createdAt.getTime())))
  const gap = elapsed - item.progress.done / item.progress.total
  return gap <= 0.15 ? 'on_track' : gap <= 0.35 ? 'needs_attention' : 'at_risk'
}

export type Horizon = 'now' | 'next' | 'later' | 'done'

/**
 * Where an item sits on a roadmap that is not drawn month by month: due within a month (or late) is now,
 * within three months is next, beyond is later. Without a date, a started item is now and the others later.
 */
export function horizonOf(item: { targetDate: string | null, finished: boolean, progress: Progress }, now = new Date()): Horizon {
  if (item.finished) {
    return 'done'
  }
  if (!item.targetDate) {
    return item.progress.done ? 'now' : 'later'
  }
  const days = (new Date(`${item.targetDate}T00:00:00Z`).getTime() - new Date(`${isoDay(now)}T00:00:00Z`).getTime()) / DAY
  return days <= 31 ? 'now' : days <= 92 ? 'next' : 'later'
}

function projectFilter(table: typeof milestones | typeof releases, workspaceId: string, visible: ProjectScope, projectId?: string): SQL {
  return and(eq(table.workspaceId, workspaceId), visible(table.projectId), projectId ? eq(table.projectId, projectId) : undefined)!
}

function notFound(name: string): never {
  throw createError({ status: 404, message: `${name} not found` })
}

const milestoneColumns = { id: milestones.id, projectId: milestones.projectId, name: milestones.name, description: milestones.description, targetDate: milestones.targetDate, closedAt: milestones.closedAt, createdAt: milestones.createdAt }

export async function listMilestones(db: Db, actorId: string, workspaceId: string, projectId?: string) {
  const { visible } = await requireReader(db, workspaceId, actorId)
  const rows = await db.select(milestoneColumns).from(milestones).where(projectFilter(milestones, workspaceId, visible, projectId)).orderBy(asc(milestones.targetDate), asc(milestones.name))
  return withProgress(rows, await progressBy(db, workspaceId, tasks.milestoneId, rows.map(r => r.id), visible))
    .map((row) => {
      const finished = row.closedAt !== null
      return { ...row, health: healthOf({ ...row, finished }), horizon: horizonOf({ ...row, finished }) }
    })
}

export async function createMilestone(db: Db, actorId: string, workspaceId: string, input: CreateMilestoneInput) {
  await requireOn(db, actorId, workspaceId, input.projectId, 'member')
  await assertProject(db, workspaceId, input.projectId)
  return db.transaction(async (tx) => {
    const [row] = await tx.insert(milestones).values({ workspaceId, ...input }).returning(milestoneColumns)
    await logActivity(tx, { workspaceId, actorId, entityType: 'milestone', entityId: row!.id, action: 'created', data: { name: row!.name } })
    return row!
  })
}

export async function updateMilestone(db: Db, actorId: string, workspaceId: string, id: string, input: UpdateMilestoneInput) {
  await requireOnEntity(db, actorId, workspaceId, milestones, id, 'member')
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
  await requireOnEntity(db, actorId, workspaceId, milestones, id, 'admin')
  await db.transaction(async (tx) => {
    const [row] = await tx.delete(milestones).where(and(eq(milestones.workspaceId, workspaceId), eq(milestones.id, id))).returning({ name: milestones.name })
    if (!row) {
      notFound('Milestone')
    }
    await logActivity(tx, { workspaceId, actorId, entityType: 'milestone', entityId: id, action: 'deleted', data: { name: row.name } })
  })
}

/** Shared cycles (no project) belong to every project. */
function cycleScope(visible: ProjectScope, projectId?: string) {
  const own = and(visible(cycles.projectId), projectId ? eq(cycles.projectId, projectId) : undefined)
  return own ? or(isNull(cycles.projectId), own) : undefined
}

const cycleColumns = { id: cycles.id, projectId: cycles.projectId, name: cycles.name, startDate: cycles.startDate, endDate: cycles.endDate }

export async function listCycles(db: Db, actorId: string, workspaceId: string, projectId?: string) {
  const { visible } = await requireReader(db, workspaceId, actorId)
  const rows = await db
    .select(cycleColumns)
    .from(cycles)
    .where(and(eq(cycles.workspaceId, workspaceId), cycleScope(visible, projectId)))
    .orderBy(asc(cycles.startDate))
  return withProgress(rows, await progressBy(db, workspaceId, tasks.cycleId, rows.map(r => r.id), visible))
}

export async function createCycle(db: Db, actorId: string, workspaceId: string, input: CreateCycleInput) {
  await requireOn(db, actorId, workspaceId, input.projectId, 'member')
  if (input.projectId) {
    await requireModule(db, workspaceId, input.projectId, 'cycles')
  }
  return db.transaction(async (tx) => {
    const [row] = await tx.insert(cycles).values({ workspaceId, ...input }).returning(cycleColumns)
    await logActivity(tx, { workspaceId, actorId, entityType: 'cycle', entityId: row!.id, action: 'created', data: { name: row!.name } })
    return row!
  })
}

export async function updateCycle(db: Db, actorId: string, workspaceId: string, id: string, input: UpdateCycleInput) {
  await requireOnEntity(db, actorId, workspaceId, cycles, id, 'member')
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
  await requireOnEntity(db, actorId, workspaceId, cycles, id, 'admin')
  await db.transaction(async (tx) => {
    const [row] = await tx.delete(cycles).where(and(eq(cycles.workspaceId, workspaceId), eq(cycles.id, id))).returning({ name: cycles.name })
    if (!row) {
      notFound('Cycle')
    }
    await logActivity(tx, { workspaceId, actorId, entityType: 'cycle', entityId: id, action: 'deleted', data: { name: row.name } })
  })
}

const releaseColumns = { id: releases.id, projectId: releases.projectId, name: releases.name, description: releases.description, notes: releases.notes, targetDate: releases.targetDate, releasedAt: releases.releasedAt, createdAt: releases.createdAt }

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
  const gitlab = await gitlabReleaseLinks(db, workspaceId, rows)
  return withProgress(rows, toProgress(counts)).map((row) => {
    const finished = row.releasedAt !== null
    return { ...row, ...gitlab(row), health: healthOf({ ...row, finished }), horizon: horizonOf({ ...row, finished }) }
  })
}

export async function createRelease(db: Db, actorId: string, workspaceId: string, input: CreateReleaseInput) {
  await requireOn(db, actorId, workspaceId, input.projectId, 'member')
  await requireModule(db, workspaceId, input.projectId, 'releases')
  return db.transaction(async (tx) => {
    const [row] = await tx.insert(releases).values({ workspaceId, ...input }).returning(releaseColumns)
    await logActivity(tx, { workspaceId, actorId, entityType: 'release', entityId: row!.id, action: 'created', data: { name: row!.name } })
    return row!
  })
}

export async function updateRelease(db: Db, actorId: string, workspaceId: string, id: string, input: UpdateReleaseInput) {
  await requireOnEntity(db, actorId, workspaceId, releases, id, 'member')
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
  await requireOnEntity(db, actorId, workspaceId, releases, id, 'admin')
  await db.transaction(async (tx) => {
    const [row] = await tx.delete(releases).where(and(eq(releases.workspaceId, workspaceId), eq(releases.id, id))).returning({ name: releases.name })
    if (!row) {
      notFound('Release')
    }
    await logActivity(tx, { workspaceId, actorId, entityType: 'release', entityId: id, action: 'deleted', data: { name: row.name } })
  })
}

const DAY = 86400000
const maxReportDays = 366

function isoDay(date: Date) {
  return date.toISOString().slice(0, 10)
}

/** Burnup data of a cycle or milestone: scope and done tasks per day (canceled excluded), and load per assignee. */
export async function getPlanningReport(db: Db, actorId: string, workspaceId: string, kind: 'cycle' | 'milestone', id: string, now = new Date()) {
  const { visible } = await requireReader(db, workspaceId, actorId)
  const today = isoDay(now)
  const [target] = kind === 'cycle'
    ? await db.select({ name: cycles.name, start: cycles.startDate, end: cycles.endDate }).from(cycles).where(and(eq(cycles.workspaceId, workspaceId), eq(cycles.id, id), cycleScope(visible)))
    : await db
        .select({ name: milestones.name, start: sql<string>`to_char(${milestones.createdAt} at time zone 'UTC', 'YYYY-MM-DD')`, end: milestones.targetDate })
        .from(milestones)
        .where(and(eq(milestones.workspaceId, workspaceId), eq(milestones.id, id), visible(milestones.projectId)))
  if (!target) {
    notFound(kind === 'cycle' ? 'Cycle' : 'Milestone')
  }
  const startDate = target.start
  const endDate = target.end && target.end >= startDate ? target.end : (today > startDate ? today : startDate)

  const column = kind === 'cycle' ? tasks.cycleId : tasks.milestoneId
  const rows = await db
    .select({ id: tasks.id, status: tasks.status, assigneeId: tasks.assigneeId, assigneeName: users.name, createdAt: tasks.createdAt, updatedAt: tasks.updatedAt })
    .from(tasks)
    .leftJoin(users, eq(users.id, tasks.assigneeId))
    .where(and(eq(tasks.workspaceId, workspaceId), eq(column, id), ne(tasks.status, 'canceled'), visible(tasks.projectId)))
  const doneIds = rows.filter(row => row.status === 'done').map(row => row.id)
  const doneEvents = doneIds.length
    ? await db
        .select({ taskId: activityLog.entityId, at: max(activityLog.createdAt) })
        .from(activityLog)
        .where(and(
          eq(activityLog.workspaceId, workspaceId),
          eq(activityLog.entityType, 'task'),
          eq(activityLog.action, 'updated'),
          sql`${activityLog.data}->>'status' = 'done'`,
          inArray(activityLog.entityId, doneIds)
        ))
        .groupBy(activityLog.entityId)
    : []
  const doneAt = new Map(doneEvents.map(event => [event.taskId, event.at]))
  const created = rows.map(row => isoDay(row.createdAt))
  const completed = rows.filter(row => row.status === 'done').map(row => isoDay(doneAt.get(row.id) ?? row.updatedAt))

  const days: { date: string, scope: number | null, done: number | null }[] = []
  const first = new Date(`${startDate}T00:00:00Z`).getTime()
  for (let i = 0; i < maxReportDays; i++) {
    const date = isoDay(new Date(first + i * DAY))
    if (date > endDate) {
      break
    }
    days.push(date > today
      ? { date, scope: null, done: null }
      : { date, scope: created.filter(day => day <= date).length, done: completed.filter(day => day <= date).length })
  }

  // The ideal pace burns today's scope evenly down to zero on the end date. `behind` compares it with what is left today.
  const last = Math.max(days.length - 1, 1)
  const idealLeft = (i: number) => Math.round(rows.length * (1 - i / last) * 10) / 10
  const todayIndex = today > endDate ? days.length - 1 : days.findIndex(day => day.date === today)
  const behind = todayIndex === -1 ? null : Math.round(rows.length - completed.length - idealLeft(todayIndex))

  const load = new Map<string | null, { assigneeId: string | null, name: string | null, open: number, done: number }>()
  for (const row of rows) {
    const entry = load.get(row.assigneeId) ?? { assigneeId: row.assigneeId, name: row.assigneeName, open: 0, done: 0 }
    entry[row.status === 'done' ? 'done' : 'open']++
    load.set(row.assigneeId, entry)
  }

  return {
    name: target.name,
    startDate,
    endDate,
    total: rows.length,
    done: completed.length,
    behind,
    days: days.map((day, i) => ({ ...day, idealLeft: idealLeft(i) })),
    load: [...load.values()].sort((a, b) => b.open + b.done - a.open - a.done)
  }
}

const viewColumns = {
  id: savedFilters.id,
  projectId: savedFilters.projectId,
  userId: savedFilters.userId,
  name: savedFilters.name,
  scope: savedFilters.scope,
  display: savedFilters.display,
  filter: savedFilters.filter,
  sort: savedFilters.sort,
  layout: savedFilters.layout,
  updatedAt: savedFilters.updatedAt
}

/**
 * filter, sort and layout as stored are only typed, not checked: older rows may not match the schemas.
 * Whatever does not parse falls back to no filter and the default order and columns.
 */
function readView<T extends { filter: unknown, sort: unknown, layout: unknown }>(row: T) {
  return {
    ...row,
    filter: viewFilterSchema.safeParse(row.filter).data ?? {},
    sort: viewSortSchema.nullable().safeParse(row.sort).data ?? null,
    layout: tableLayoutSchema.nullable().safeParse(row.layout).data ?? null
  }
}

type View = { id: string, projectId: string | null, userId: string, name: string, scope: ViewScope }

/** The actor's own views, and the shared ones, of the projects they can see or of every project. */
export function visibleViews(workspaceId: string, actorId: string, visible: ProjectScope) {
  const project = visible(savedFilters.projectId)
  return and(
    eq(savedFilters.workspaceId, workspaceId),
    or(eq(savedFilters.userId, actorId), eq(savedFilters.scope, 'shared')),
    project && or(isNull(savedFilters.projectId), project)
  )
}

/** A shared view is changed by its author while they can edit, or by an admin. A personal one is only seen, so changed, by its author. */
function canChange(role: Role, actorId: string, view: Pick<View, 'userId' | 'scope'>) {
  return view.scope === 'personal' || hasRole(role, 'admin') || (view.userId === actorId && hasRole(role, 'member'))
}

async function requireChange(db: Db, actorId: string, workspaceId: string, view: Pick<View, 'userId' | 'projectId' | 'scope'>) {
  const role = await requireOn(db, actorId, workspaceId, view.projectId, 'viewer')
  if (!canChange(role, actorId, view)) {
    throw createError({ status: 403, message: 'Only its author or an admin can change a shared view' })
  }
}

/** Shared views go to the activity log; personal ones only tell their author's other tabs. */
async function logView(tx: Tx, actorId: string, workspaceId: string, before: View | null, after: View | null) {
  const view = (after ?? before)!
  if (before?.scope !== 'shared' && after?.scope !== 'shared') {
    return publishPersonalEvent(tx, workspaceId, 'saved_filter', actorId, !before ? 'created' : after ? 'updated' : 'deleted')
  }
  const action = !after ? 'deleted' : before?.scope !== 'shared' ? 'shared' : after.scope !== 'shared' ? 'unshared' : 'updated'
  await logActivity(tx, { workspaceId, actorId, entityType: 'saved_filter', entityId: view.id, action, data: { name: view.name, projectId: view.projectId } })
}

/** Views the actor can open, with whether they may change them. */
export async function listSavedFilters(db: Db, actorId: string, workspaceId: string) {
  const { role, visible } = await requireReader(db, workspaceId, actorId)
  const rows = await db.select(viewColumns).from(savedFilters).where(visibleViews(workspaceId, actorId, visible)).orderBy(asc(savedFilters.name))
  const projectRoles = await getProjectRoles(db, workspaceId, [...new Set(rows.flatMap(row => row.projectId ?? []))], actorId)
  return rows.map(row => ({ ...readView(row), editable: canChange(row.projectId ? projectRoles.get(row.projectId) ?? role : role, actorId, row) }))
}

export async function getSavedFilter(db: Db, actorId: string, workspaceId: string, id: string) {
  const { visible } = await requireReader(db, workspaceId, actorId)
  const [row] = await db.select(viewColumns).from(savedFilters).where(and(visibleViews(workspaceId, actorId, visible), eq(savedFilters.id, id)))
  if (!row) {
    notFound('View')
  }
  return readView(row)
}

/** A project view only shows its own project. */
function viewFilter(projectId: string | null, filter: ViewFilter) {
  if (!projectId) {
    return filter
  }
  const { projectId: _projectId, ...rest } = filter
  return rest
}

export async function createSavedFilter(db: Db, actorId: string, workspaceId: string, input: CreateSavedFilterInput) {
  await requireChange(db, actorId, workspaceId, { ...input, userId: actorId })
  return db.transaction(async (tx) => {
    const [row] = await tx.insert(savedFilters)
      .values({ workspaceId, userId: actorId, ...input, filter: viewFilter(input.projectId, input.filter) })
      .returning(viewColumns)
    await logView(tx, actorId, workspaceId, null, row!)
    return readView(row!)
  })
}

export async function updateSavedFilter(db: Db, actorId: string, workspaceId: string, id: string, input: UpdateSavedFilterInput) {
  const before = await getSavedFilter(db, actorId, workspaceId, id)
  await requireChange(db, actorId, workspaceId, before)
  if (input.scope) {
    await requireChange(db, actorId, workspaceId, { ...before, scope: input.scope })
  }
  return db.transaction(async (tx) => {
    const [row] = await tx.update(savedFilters)
      .set({ ...input, filter: input.filter && viewFilter(before.projectId, input.filter), updatedAt: new Date() })
      .where(and(eq(savedFilters.workspaceId, workspaceId), eq(savedFilters.id, id)))
      .returning(viewColumns)
    await logView(tx, actorId, workspaceId, before, row!)
    return readView(row!)
  })
}

export async function deleteSavedFilter(db: Db, actorId: string, workspaceId: string, id: string) {
  const view = await getSavedFilter(db, actorId, workspaceId, id)
  await requireChange(db, actorId, workspaceId, view)
  await db.transaction(async (tx) => {
    await tx.delete(savedFilters).where(and(eq(savedFilters.workspaceId, workspaceId), eq(savedFilters.id, id)))
    await logView(tx, actorId, workspaceId, view, null)
  })
}
