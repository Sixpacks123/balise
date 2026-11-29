import { and, asc, eq, gt, gte, ilike, inArray, isNull, lte, or, sql, type SQL } from 'drizzle-orm'
import { alias } from 'drizzle-orm/pg-core'
import { createError } from 'nuxt/server'
import { labelScope, nextDueDate, taskRefPattern, type BulkUpdateTasksInput, type CreateTaskInput, type TaskQuery, type UpdateTaskInput } from '#shared/schemas/tasks'
import type { ApprovalStatus } from '#shared/schemas/approvals'
import { escapeLike, type Db, type Tx } from '../db'
import { activityLog, approvals, cycles, epics, gitlabItems, labels, milestones, projects, releases, taskDependencies, taskLabels, taskReleases, tasks } from '../db/schema'
import { getMemberRole, getProjectRole, hasRole, requireProjectRole, requireReader, type ProjectScope, type Role } from './access'
import { logActivity } from './activity'
import { latestApprovals, restartApproval } from './approvals'
import { assertLabels } from './labels'
import { queueIssueCreation, queueTaskPush, skipIssuesOf } from './gitlab-issues'
import { requireModule } from './projects'

const parents = alias(tasks, 'parents')

const columns = {
  id: tasks.id,
  projectId: tasks.projectId,
  projectKey: projects.key,
  number: tasks.number,
  parentId: tasks.parentId,
  parentNumber: parents.number,
  title: tasks.title,
  description: tasks.description,
  status: tasks.status,
  priority: tasks.priority,
  assigneeId: tasks.assigneeId,
  milestoneId: tasks.milestoneId,
  cycleId: tasks.cycleId,
  epicId: tasks.epicId,
  dueDate: tasks.dueDate,
  recurrence: tasks.recurrence,
  position: tasks.position,
  createdAt: tasks.createdAt,
  updatedAt: tasks.updatedAt
}

function selectTasks(db: Db | Tx, workspaceId: string, where: SQL | undefined, visible?: ProjectScope) {
  return db
    .select(columns)
    .from(tasks)
    .innerJoin(projects, and(eq(projects.id, tasks.projectId), eq(projects.workspaceId, workspaceId)))
    .leftJoin(parents, and(eq(parents.id, tasks.parentId), eq(parents.workspaceId, workspaceId)))
    .where(and(eq(tasks.workspaceId, workspaceId), visible?.(tasks.projectId), where))
}

type TaskRow = Awaited<ReturnType<typeof selectTasks>>[number]

const linked = alias(tasks, 'linked')
const linkedProjects = alias(projects, 'linked_projects')

function selectDependencies(db: Db | Tx, workspaceId: string, side: 'blockedBy' | 'blocks', ids: string[], visible?: ProjectScope) {
  const [own, other] = side === 'blockedBy' ? [taskDependencies.blockedId, taskDependencies.blockerId] : [taskDependencies.blockerId, taskDependencies.blockedId]
  return db
    .select({ taskId: own, id: linked.id, projectKey: linkedProjects.key, number: linked.number, title: linked.title, status: linked.status, dueDate: linked.dueDate })
    .from(taskDependencies)
    .innerJoin(linked, and(eq(linked.id, other), eq(linked.workspaceId, workspaceId)))
    .innerJoin(linkedProjects, eq(linkedProjects.id, linked.projectId))
    .where(and(eq(taskDependencies.workspaceId, workspaceId), inArray(own, ids), visible?.(linked.projectId)))
}

type DependencyRow = Awaited<ReturnType<typeof selectDependencies>>[number]

function linkedTasks(rows: DependencyRow[], taskId: string) {
  return rows.filter(row => row.taskId === taskId).map(({ taskId: _taskId, projectKey, number, ...row }) => ({ ...row, ref: `${projectKey}-${number}` }))
}

async function withLabels(db: Db | Tx, workspaceId: string, rows: TaskRow[], visible?: ProjectScope) {
  const ids = rows.map(row => row.id)
  const [labelLinks, releaseLinks, blockedBy, blocks, approval] = ids.length
    ? await Promise.all([
        db.select({ taskId: taskLabels.taskId, id: taskLabels.labelId }).from(taskLabels).where(and(eq(taskLabels.workspaceId, workspaceId), inArray(taskLabels.taskId, ids))),
        db.select({ taskId: taskReleases.taskId, id: taskReleases.releaseId }).from(taskReleases).where(and(eq(taskReleases.workspaceId, workspaceId), inArray(taskReleases.taskId, ids))),
        selectDependencies(db, workspaceId, 'blockedBy', ids, visible),
        selectDependencies(db, workspaceId, 'blocks', ids, visible),
        latestApprovals(db, workspaceId, ids)
      ])
    : [[], [], [], [], new Map<string, ApprovalStatus>()]
  return rows.map(({ parentNumber, ...row }) => ({
    ...row,
    ref: `${row.projectKey}-${row.number}`,
    parentRef: parentNumber === null ? null : `${row.projectKey}-${parentNumber}`,
    labelIds: labelLinks.filter(link => link.taskId === row.id).map(link => link.id),
    releaseIds: releaseLinks.filter(link => link.taskId === row.id).map(link => link.id),
    blockedBy: linkedTasks(blockedBy, row.id),
    blocks: linkedTasks(blocks, row.id),
    /** Latest approval request, canceled ones left out */
    approval: approval.get(row.id) ?? null
  }))
}

export type Task = Awaited<ReturnType<typeof withLabels>>[number]

/** Tasks edited, commented, logged in the activity or touched in GitLab (issue, merge request, pipeline) after a time. */
function changedSince(db: Db, workspaceId: string, since: Date) {
  const recent = and(eq(activityLog.workspaceId, workspaceId), gt(activityLog.createdAt, since))
  return or(
    gt(tasks.updatedAt, since),
    inArray(tasks.id, db.select({ id: activityLog.entityId }).from(activityLog).where(and(recent, eq(activityLog.entityType, 'task')))),
    inArray(tasks.id, db.select({ id: sql<string>`(${activityLog.data}->>'taskId')::uuid` }).from(activityLog).where(and(recent, eq(activityLog.entityType, 'comment')))),
    inArray(tasks.id, db.select({ id: gitlabItems.taskId }).from(gitlabItems).where(and(eq(gitlabItems.workspaceId, workspaceId), gt(gitlabItems.updatedAt, since))))
  )
}

/**
 * Time to pass back as since, a minute before now: change times are those of the start of their transaction,
 * so a write committed during the read is seen again by the next one rather than lost.
 */
export async function changeMark(db: Db) {
  const [row] = await db.execute<{ at: string }>(sql`select to_char((now() - interval '1 minute') at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"') as at`)
  return row!.at
}

export async function listTasks(db: Db, actorId: string, workspaceId: string, query: TaskQuery & { ids?: string[], changedSince?: Date }) {
  const { visible } = await requireReader(db, workspaceId, actorId)
  const rows = await selectTasks(db, workspaceId, and(
    isNull(projects.archivedAt),
    query.ids ? inArray(tasks.id, query.ids) : undefined,
    query.projectId ? eq(tasks.projectId, query.projectId) : undefined,
    query.parentId ? eq(tasks.parentId, query.parentId) : undefined,
    query.status?.length ? inArray(tasks.status, query.status) : undefined,
    query.assigneeId ? eq(tasks.assigneeId, query.assigneeId) : undefined,
    query.labelId
      ? inArray(tasks.id, db.select({ id: taskLabels.taskId }).from(taskLabels).where(and(eq(taskLabels.workspaceId, workspaceId), eq(taskLabels.labelId, query.labelId))))
      : undefined,
    query.milestoneId ? eq(tasks.milestoneId, query.milestoneId) : undefined,
    query.cycleId ? eq(tasks.cycleId, query.cycleId) : undefined,
    query.releaseId
      ? inArray(tasks.id, db.select({ id: taskReleases.taskId }).from(taskReleases).where(and(eq(taskReleases.workspaceId, workspaceId), eq(taskReleases.releaseId, query.releaseId))))
      : undefined,
    query.dueFrom ? gte(tasks.dueDate, query.dueFrom) : undefined,
    query.dueTo ? lte(tasks.dueDate, query.dueTo) : undefined,
    query.awaitingApproval
      ? inArray(tasks.id, db.select({ id: approvals.taskId }).from(approvals).where(and(eq(approvals.workspaceId, workspaceId), eq(approvals.status, 'pending'))))
      : undefined,
    query.q ? ilike(tasks.title, `%${escapeLike(query.q)}%`) : undefined,
    query.changedSince ? changedSince(db, workspaceId, query.changedSince) : undefined
  ), visible)
    .orderBy(asc(tasks.position), asc(tasks.number))
    .limit(query.limit)
    .offset(query.offset ?? 0)
  return withLabels(db, workspaceId, rows, visible)
}

async function findTask(db: Db | Tx, workspaceId: string, where: SQL, visible?: ProjectScope) {
  const [row] = await selectTasks(db, workspaceId, where, visible)
  if (!row) {
    throw createError({ status: 404, message: 'Task not found' })
  }
  const [task] = await withLabels(db, workspaceId, [row], visible)
  return task!
}

async function findTasks(db: Db, workspaceId: string, taskIds: string[]) {
  const ids = [...new Set(taskIds)]
  const rows = await selectTasks(db, workspaceId, inArray(tasks.id, ids)).orderBy(asc(tasks.number))
  if (rows.length !== ids.length) {
    throw createError({ status: 404, message: 'Task not found' })
  }
  return withLabels(db, workspaceId, rows)
}

/** References of the tasks deleted after since, oldest first, in the projects the reader may see. */
export async function listDeletedTaskRefs(db: Db, actorId: string, workspaceId: string, since: Date, limit: number, projectId?: string) {
  const { visible } = await requireReader(db, workspaceId, actorId)
  const rows = await db.select({ ref: sql<string>`${activityLog.data}->>'ref'` }).from(activityLog)
    .innerJoin(projects, and(eq(projects.workspaceId, workspaceId), eq(projects.id, sql`(${activityLog.data}->>'projectId')::uuid`)))
    .where(and(
      eq(activityLog.workspaceId, workspaceId),
      eq(activityLog.entityType, 'task'),
      eq(activityLog.action, 'deleted'),
      gt(activityLog.createdAt, since),
      projectId ? eq(projects.id, projectId) : undefined,
      visible(projects.id)
    ))
    .orderBy(asc(activityLog.createdAt))
    .limit(limit)
  return rows.map(row => row.ref)
}

/** The task, and whether it, its comments or its GitLab items changed after since. */
export async function getTaskChanges(db: Db, actorId: string, workspaceId: string, ref: string, since: Date) {
  const task = await getTaskByRef(db, actorId, workspaceId, ref)
  const [changed] = await db.select({ id: tasks.id }).from(tasks)
    .where(and(eq(tasks.workspaceId, workspaceId), eq(tasks.id, task.id), changedSince(db, workspaceId, since)))
    .limit(1)
  return { task, changed: Boolean(changed) }
}

export async function getTask(db: Db, actorId: string, workspaceId: string, taskId: string) {
  const { visible } = await requireReader(db, workspaceId, actorId)
  return findTask(db, workspaceId, eq(tasks.id, taskId), visible)
}

export function parseTaskRef(ref: string) {
  const match = taskRefPattern.exec(ref.trim().toUpperCase())
  if (!match) {
    throw createError({ status: 400, message: 'Task reference looks like KEY-123' })
  }
  return { key: match[1]!, number: Number(match[2]) }
}

export async function getTaskByRef(db: Db, actorId: string, workspaceId: string, ref: string) {
  const { visible } = await requireReader(db, workspaceId, actorId)
  const { key, number } = parseTaskRef(ref)
  return findTask(db, workspaceId, and(eq(projects.key, key), eq(tasks.number, number))!, visible)
}

async function assertAssignee(db: Db, workspaceId: string, projectId: string, assigneeId: string | null | undefined) {
  if (!assigneeId) {
    return
  }
  if (!(await getMemberRole(db, workspaceId, assigneeId))) {
    throw createError({ status: 400, message: 'Assignee is not a member of this workspace' })
  }
  if (!(await getProjectRole(db, workspaceId, projectId, assigneeId))) {
    throw createError({ status: 400, message: 'Assignee has no access to this project' })
  }
}

async function assertPlanning(db: Db, workspaceId: string, projectId: string, input: { milestoneId?: string | null, cycleId?: string | null, releaseIds?: string[] }) {
  if (input.cycleId) {
    await requireModule(db, workspaceId, projectId, 'cycles')
  }
  if (input.releaseIds?.length) {
    await requireModule(db, workspaceId, projectId, 'releases')
  }
  const checks = [
    { table: milestones, ids: input.milestoneId ? [input.milestoneId] : [], name: 'milestone' },
    { table: cycles, ids: input.cycleId ? [input.cycleId] : [], name: 'cycle' },
    { table: releases, ids: [...new Set(input.releaseIds ?? [])], name: 'release' }
  ]
  for (const { table, ids, name } of checks) {
    if (!ids.length) {
      continue
    }
    const sameProject = table === cycles ? or(eq(table.projectId, projectId), isNull(table.projectId)) : eq(table.projectId, projectId)
    const found = await db.select({ id: table.id }).from(table).where(and(eq(table.workspaceId, workspaceId), sameProject, inArray(table.id, ids)))
    if (found.length !== ids.length) {
      throw createError({ status: 400, message: `Unknown ${name} for this project` })
    }
  }
}

/** An epic holds tasks of its own project only. */
async function assertEpic(db: Db, workspaceId: string, projectId: string, epicId: string | null | undefined) {
  if (!epicId) {
    return
  }
  const [epic] = await db.select({ id: epics.id }).from(epics).where(and(eq(epics.workspaceId, workspaceId), eq(epics.projectId, projectId), eq(epics.id, epicId)))
  if (!epic) {
    throw createError({ status: 400, message: 'Unknown epic' })
  }
}

async function assertParent(db: Db, workspaceId: string, projectId: string, parentId: string | null | undefined, taskId?: string) {
  if (!parentId) {
    return
  }
  if (parentId === taskId) {
    throw createError({ status: 400, message: 'A task cannot be its own parent' })
  }
  const parent = await db.query.tasks.findFirst({
    columns: { parentId: true },
    where: and(eq(tasks.workspaceId, workspaceId), eq(tasks.projectId, projectId), eq(tasks.id, parentId))
  })
  if (!parent) {
    throw createError({ status: 400, message: 'Unknown parent task for this project' })
  }
  if (parent.parentId) {
    throw createError({ status: 400, message: 'A subtask cannot have subtasks' })
  }
  if (taskId) {
    const child = await db.query.tasks.findFirst({ columns: { id: true }, where: and(eq(tasks.workspaceId, workspaceId), eq(tasks.parentId, taskId)) })
    if (child) {
      throw createError({ status: 400, message: 'A task with subtasks cannot become a subtask' })
    }
  }
}

async function setBlockers(tx: Tx, workspaceId: string, taskId: string, blockerIds: string[]) {
  const unique = [...new Set(blockerIds)]
  if (unique.includes(taskId)) {
    throw createError({ status: 400, message: 'A task cannot block itself' })
  }
  if (unique.length) {
    const found = await tx.select({ id: tasks.id }).from(tasks).where(and(eq(tasks.workspaceId, workspaceId), inArray(tasks.id, unique)))
    if (found.length !== unique.length) {
      throw createError({ status: 400, message: 'Unknown blocking task' })
    }
    const edges = await tx.select({ blockerId: taskDependencies.blockerId, blockedId: taskDependencies.blockedId }).from(taskDependencies).where(eq(taskDependencies.workspaceId, workspaceId))
    const blockersOf = new Map<string, string[]>()
    for (const edge of edges) {
      if (edge.blockedId !== taskId) {
        blockersOf.set(edge.blockedId, [...blockersOf.get(edge.blockedId) ?? [], edge.blockerId])
      }
    }
    const seen = new Set<string>()
    const queue = [...unique]
    while (queue.length) {
      const id = queue.pop()!
      if (id === taskId) {
        throw createError({ status: 400, message: 'This dependency would create a cycle' })
      }
      if (!seen.has(id)) {
        seen.add(id)
        queue.push(...blockersOf.get(id) ?? [])
      }
    }
  }
  await tx.delete(taskDependencies).where(and(eq(taskDependencies.workspaceId, workspaceId), eq(taskDependencies.blockedId, taskId)))
  if (unique.length) {
    await tx.insert(taskDependencies).values(unique.map(blockerId => ({ workspaceId, blockerId, blockedId: taskId })))
  }
}

async function setReleases(tx: Tx, workspaceId: string, taskId: string, releaseIds: string[]) {
  await tx.delete(taskReleases).where(and(eq(taskReleases.workspaceId, workspaceId), eq(taskReleases.taskId, taskId)))
  const unique = [...new Set(releaseIds)]
  if (unique.length) {
    await tx.insert(taskReleases).values(unique.map(releaseId => ({ workspaceId, taskId, releaseId })))
  }
}

/** Of several labels in the same scope, the last one given wins, like a scoped label in GitLab. */
async function exclusiveLabels(tx: Tx, workspaceId: string, labelIds: string[]) {
  const ids = [...new Set(labelIds)]
  if (ids.length < 2) {
    return ids
  }
  const rows = await tx.select({ id: labels.id, name: labels.name }).from(labels).where(and(eq(labels.workspaceId, workspaceId), inArray(labels.id, ids)))
  const scopeOf = (id: string) => labelScope(rows.find(row => row.id === id)?.name ?? '')
  return ids.filter((id, index) => {
    const scope = scopeOf(id)
    return !scope || !ids.slice(index + 1).some(other => scopeOf(other) === scope)
  })
}

export async function setLabels(tx: Tx, workspaceId: string, taskId: string, labelIds: string[]) {
  await tx.delete(taskLabels).where(and(eq(taskLabels.workspaceId, workspaceId), eq(taskLabels.taskId, taskId)))
  const unique = await exclusiveLabels(tx, workspaceId, labelIds)
  if (unique.length) {
    await tx.insert(taskLabels).values(unique.map(labelId => ({ workspaceId, taskId, labelId })))
  }
}

/** Role and references checks of a new task, for services that then call insertTask in their own transaction. */
export async function assertNewTask(db: Db, actorId: string, workspaceId: string, input: CreateTaskInput) {
  await requireProjectRole(db, workspaceId, input.projectId, actorId, 'member')
  await assertAssignee(db, workspaceId, input.projectId, input.assigneeId)
  await assertLabels(db, workspaceId, input.labelIds)
  await assertPlanning(db, workspaceId, input.projectId, input)
  await assertParent(db, workspaceId, input.projectId, input.parentId)
  await assertEpic(db, workspaceId, input.projectId, input.epicId)
}

export async function createTask(db: Db, actorId: string, workspaceId: string, input: CreateTaskInput) {
  await assertNewTask(db, actorId, workspaceId, input)
  return db.transaction(async (tx) => {
    const id = await insertTask(tx, actorId, workspaceId, input)
    return findTask(tx, workspaceId, eq(tasks.id, id))
  })
}

/** createIssue: false for a task that comes from a GitLab issue. */
export async function insertTask(tx: Tx, actorId: string | null, workspaceId: string, input: CreateTaskInput, { createIssue = true } = {}) {
  const [project] = await tx
    .update(projects)
    .set({ taskCounter: sql`${projects.taskCounter} + 1` })
    .where(and(eq(projects.workspaceId, workspaceId), eq(projects.id, input.projectId), isNull(projects.archivedAt)))
    .returning({ key: projects.key, number: projects.taskCounter })
  if (!project) {
    throw createError({ status: 404, message: 'Project not found' })
  }
  const { labelIds, releaseIds, ...fields } = input
  const [row] = await tx
    .insert(tasks)
    .values({ ...fields, workspaceId, number: project.number, position: project.number, createdById: actorId })
    .returning({ id: tasks.id })
  await setLabels(tx, workspaceId, row!.id, labelIds)
  await setReleases(tx, workspaceId, row!.id, releaseIds)
  const ref = `${project.key}-${project.number}`
  await logActivity(tx, { workspaceId, actorId, entityType: 'task', entityId: row!.id, action: 'created', data: { ref, title: input.title } })
  if (createIssue) {
    await queueIssueCreation(tx, workspaceId, input.projectId, row!.id)
  }
  return row!.id
}

/** For a task marked done outside updateTask, such as from GitLab. */
export async function scheduleNextOccurrenceOf(tx: Tx, actorId: string | null, workspaceId: string, taskId: string) {
  await scheduleNextOccurrence(tx, actorId, workspaceId, await findTask(tx, workspaceId, eq(tasks.id, taskId)))
}

async function scheduleNextOccurrence(tx: Tx, actorId: string | null, workspaceId: string, task: Task) {
  if (!task.recurrence) {
    return
  }
  await tx.update(tasks).set({ recurrence: null }).where(and(eq(tasks.workspaceId, workspaceId), eq(tasks.id, task.id)))
  await insertTask(tx, actorId, workspaceId, {
    projectId: task.projectId,
    parentId: task.parentId,
    title: task.title,
    description: task.description,
    status: 'todo',
    priority: task.priority,
    assigneeId: task.assigneeId,
    dueDate: nextDueDate(task.dueDate ?? new Date().toISOString().slice(0, 10), task.recurrence),
    recurrence: task.recurrence,
    labelIds: task.labelIds,
    milestoneId: task.milestoneId,
    cycleId: null,
    releaseIds: []
  })
}

/** A task waiting for approval, or refused, cannot be done; a project admin may override it, and the activity says so. */
function assertApproval(task: Task, input: UpdateTaskInput, role: Role) {
  if (input.status !== 'done' || task.status === 'done' || !task.approval || task.approval === 'approved') {
    return false
  }
  if (!input.overrideApproval) {
    throw createError({ status: 409, message: `${task.ref} is ${task.approval === 'pending' ? 'waiting for approval' : 'not approved'}` })
  }
  if (!hasRole(role, 'admin')) {
    throw createError({ status: 403, message: 'Only a project admin can mark done without approval' })
  }
  return true
}

export async function updateTask(db: Db, actorId: string, workspaceId: string, taskId: string, input: UpdateTaskInput) {
  const before = await findTask(db, workspaceId, eq(tasks.id, taskId))
  const role = await requireProjectRole(db, workspaceId, before.projectId, actorId, 'member')
  const overridden = assertApproval(before, input, role)
  await assertAssignee(db, workspaceId, before.projectId, input.assigneeId)
  await assertLabels(db, workspaceId, input.labelIds)
  await assertPlanning(db, workspaceId, before.projectId, input)
  await assertParent(db, workspaceId, before.projectId, input.parentId, taskId)
  await assertEpic(db, workspaceId, before.projectId, input.epicId)
  return db.transaction(tx => applyTaskUpdate(tx, actorId, workspaceId, before, input, overridden))
}

/** Writes a change to a task whose rights and references the caller has checked, in the caller's transaction. */
export async function applyTaskUpdate(tx: Tx, actorId: string, workspaceId: string, before: Task, input: UpdateTaskInput, overridden = false) {
  const taskId = before.id
  const { labelIds, releaseIds, blockedByIds, overrideApproval: _overrideApproval, ...fields } = input
  await tx
    .update(tasks)
    .set({ ...fields, updatedAt: new Date() })
    .where(and(eq(tasks.workspaceId, workspaceId), eq(tasks.id, taskId)))
  if (labelIds) {
    await setLabels(tx, workspaceId, taskId, labelIds)
  }
  if (releaseIds) {
    await setReleases(tx, workspaceId, taskId, releaseIds)
  }
  if (blockedByIds) {
    await setBlockers(tx, workspaceId, taskId, blockedByIds)
  }
  if (input.status === 'done' && before.status !== 'done') {
    await scheduleNextOccurrence(tx, actorId, workspaceId, await findTask(tx, workspaceId, eq(tasks.id, taskId)))
  }
  const data: Record<string, unknown> = { ref: before.ref, title: input.title ?? before.title, fields: Object.keys(input) }
  if (input.status && input.status !== before.status) {
    data.status = input.status
  }
  if (overridden) {
    data.approvalOverridden = true
  }
  if (input.description !== undefined && input.description !== before.description) {
    await restartApproval(tx, actorId, workspaceId, before)
  }
  await logActivity(tx, { workspaceId, actorId, entityType: 'task', entityId: taskId, action: 'updated', data })
  if (['title', 'description', 'status', 'dueDate', 'assigneeId', 'labelIds', 'priority', 'milestoneId'].some(field => field in input)) {
    await queueTaskPush(tx, workspaceId, taskId)
  }
  return findTask(tx, workspaceId, eq(tasks.id, taskId))
}

async function requireOnProjects(db: Db, actorId: string, workspaceId: string, found: Task[]) {
  const projectIds = [...new Set(found.map(task => task.projectId))]
  for (const projectId of projectIds) {
    await requireProjectRole(db, workspaceId, projectId, actorId, 'member')
  }
  return projectIds
}

/** Same change on several tasks, in one transaction. Labels are added or removed, not replaced. */
export async function updateTasks(db: Db, actorId: string, workspaceId: string, input: BulkUpdateTasksInput) {
  const { taskIds, addLabelIds, removeLabelIds, ...fields } = input
  const before = await findTasks(db, workspaceId, taskIds)
  const projectIds = await requireOnProjects(db, actorId, workspaceId, before)
  for (const task of before) {
    assertApproval(task, fields, 'member')
  }
  for (const projectId of projectIds) {
    await assertAssignee(db, workspaceId, projectId, fields.assigneeId)
  }
  await assertLabels(db, workspaceId, [...new Set([...addLabelIds, ...removeLabelIds])])
  if (fields.milestoneId) {
    if (projectIds.length > 1) {
      throw createError({ status: 400, message: 'A milestone can only be set on tasks of one project' })
    }
    await assertPlanning(db, workspaceId, projectIds[0]!, { milestoneId: fields.milestoneId })
  }
  const changesLabels = addLabelIds.length > 0 || removeLabelIds.length > 0
  return db.transaction(async (tx) => {
    const updated: Task[] = []
    for (const task of before) {
      const labelIds = changesLabels ? [...new Set([...task.labelIds, ...addLabelIds])].filter(id => !removeLabelIds.includes(id)) : undefined
      updated.push(await applyTaskUpdate(tx, actorId, workspaceId, task, labelIds ? { ...fields, labelIds } : fields))
    }
    return updated
  })
}

export async function deleteTask(db: Db, actorId: string, workspaceId: string, taskId: string) {
  const task = await findTask(db, workspaceId, eq(tasks.id, taskId))
  await requireProjectRole(db, workspaceId, task.projectId, actorId, 'member')
  await db.transaction(async (tx) => {
    await skipIssuesOf(tx, workspaceId, [taskId])
    await tx.delete(tasks).where(and(eq(tasks.workspaceId, workspaceId), eq(tasks.id, taskId)))
    await logActivity(tx, { workspaceId, actorId, entityType: 'task', entityId: taskId, action: 'deleted', data: { ref: task.ref, title: task.title, projectId: task.projectId } })
  })
}

export async function deleteTasks(db: Db, actorId: string, workspaceId: string, taskIds: string[]) {
  const found = await findTasks(db, workspaceId, taskIds)
  await requireOnProjects(db, actorId, workspaceId, found)
  await db.transaction(async (tx) => {
    await skipIssuesOf(tx, workspaceId, found.map(task => task.id))
    await tx.delete(tasks).where(and(eq(tasks.workspaceId, workspaceId), inArray(tasks.id, found.map(task => task.id))))
    for (const task of found) {
      await logActivity(tx, { workspaceId, actorId, entityType: 'task', entityId: task.id, action: 'deleted', data: { ref: task.ref, title: task.title, projectId: task.projectId } })
    }
  })
}
