import { randomBytes } from 'node:crypto'
import { and, asc, countDistinct, desc, eq, gte, inArray, isNotNull, isNull, max, sql, sum } from 'drizzle-orm'
import { alias } from 'drizzle-orm/pg-core'
import { createError } from 'nuxt/server'
import type { AgentAccess } from '#shared/schemas/agents'
import type { HandoffInput } from '#shared/schemas/tasks'
import type { Db, Tx } from '../db'
import { activityLog, agents, agentUsage, apiTokens, members, notifications, projectMembers, projects, tasks, users } from '../db/schema'
import { hasRole, projectScope, requireProjectRole, requireRole, type Role } from './access'
import { logActivity } from './activity'
import { insertComment } from './comments'
import { writeHandoff } from './handoffs'
import { notifyUser } from './notifications'
import { applyTaskUpdate, getTask, listTasks, parseTaskRef, updateTask } from './tasks'
import { issueApiToken, type TokenScope } from './tokens'

const roleFor = (access: AgentAccess) => access === 'read' ? 'viewer' as const : 'member' as const

/** A readable address that can never receive mail, used to assign tasks to the agent through the API. */
function agentEmail(name: string) {
  const slug = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30)
  return `${slug || 'agent'}-${randomBytes(3).toString('hex')}@agents.invalid`
}

const scopesFor = (access: AgentAccess): TokenScope[] => access === 'read' ? ['read'] : ['read', 'write']

export async function listAgents(db: Db, actorId: string, workspaceId: string) {
  await requireRole(db, workspaceId, actorId, 'viewer')
  const agent = alias(users, 'agent')
  const owner = alias(users, 'owner')
  const [rows, grants] = await Promise.all([
    db
      .select({
        id: agents.userId,
        name: agent.name,
        access: agents.access,
        allProjects: agents.allProjects,
        ownerId: agents.ownerId,
        ownerName: owner.name,
        lastUsedAt: max(apiTokens.lastUsedAt),
        createdAt: agents.createdAt
      })
      .from(agents)
      .innerJoin(agent, eq(agent.id, agents.userId))
      .leftJoin(owner, eq(owner.id, agents.ownerId))
      .leftJoin(apiTokens, eq(apiTokens.userId, agents.userId))
      .where(and(eq(agents.workspaceId, workspaceId), isNull(agent.disabledAt)))
      .groupBy(agents.userId, agent.name, owner.name)
      .orderBy(asc(agent.name)),
    db
      .select({ userId: projectMembers.userId, projectId: projectMembers.projectId })
      .from(projectMembers)
      .innerJoin(agents, eq(agents.userId, projectMembers.userId))
      .where(eq(projectMembers.workspaceId, workspaceId))
  ])
  return rows.map(({ allProjects, ...row }) => ({
    ...row,
    projectIds: allProjects ? null : grants.filter(grant => grant.userId === row.id).map(grant => grant.projectId)
  }))
}

/** The projects must be visible to the person who gives them to the agent. */
async function assertProjects(db: Db, workspaceId: string, actorId: string, role: Role, projectIds: string[]) {
  const unique = [...new Set(projectIds)]
  if (!unique.length) {
    return unique
  }
  const found = await db
    .select({ id: projects.id })
    .from(projects)
    .where(and(eq(projects.workspaceId, workspaceId), inArray(projects.id, unique), projectScope(db, workspaceId, actorId, role)(projects.id)))
  if (found.length !== unique.length) {
    throw createError({ status: 400, message: 'Unknown project' })
  }
  return unique
}

async function writeAccess(tx: Tx, workspaceId: string, agentId: string, access: AgentAccess, projectIds: string[] | null) {
  const role = roleFor(access)
  await tx.update(agents).set({ access, allProjects: projectIds === null }).where(eq(agents.userId, agentId))
  await tx.update(members).set({ role }).where(and(eq(members.workspaceId, workspaceId), eq(members.userId, agentId)))
  await tx.update(apiTokens).set({ scopes: scopesFor(access) }).where(eq(apiTokens.userId, agentId))
  await tx.delete(projectMembers).where(and(eq(projectMembers.workspaceId, workspaceId), eq(projectMembers.userId, agentId)))
  if (projectIds?.length) {
    await tx.insert(projectMembers).values(projectIds.map(projectId => ({ workspaceId, projectId, userId: agentId, role })))
  }
}

export async function createAgent(db: Db, actorId: string, workspaceId: string, input: { name: string, access: AgentAccess, projectIds: string[] | null }) {
  const role = await requireRole(db, workspaceId, actorId, 'member')
  const projectIds = input.projectIds && await assertProjects(db, workspaceId, actorId, role, input.projectIds)
  return db.transaction(async (tx) => {
    const [user] = await tx.insert(users).values({ email: agentEmail(input.name), name: input.name, passwordHash: '' }).returning({ id: users.id })
    await tx.insert(members).values({ workspaceId, userId: user!.id, role: roleFor(input.access) })
    await tx.insert(agents).values({ userId: user!.id, workspaceId, ownerId: actorId })
    await writeAccess(tx, workspaceId, user!.id, input.access, projectIds)
    const token = await issueApiToken(tx, { workspaceId, userId: user!.id, name: input.name, scopes: scopesFor(input.access) })
    await logActivity(tx, { workspaceId, actorId, entityType: 'agent', entityId: user!.id, action: 'created', data: { name: input.name } })
    return { id: user!.id, name: input.name, access: input.access, projectIds, token: token.token }
  })
}

/** Only the owner of an agent, or an admin, can change it. */
async function requireAgentManager(db: Db, actorId: string, workspaceId: string, agentId: string) {
  const role = await requireRole(db, workspaceId, actorId, 'viewer')
  const [agent] = await db
    .select({ ownerId: agents.ownerId, name: users.name, access: agents.access, allProjects: agents.allProjects })
    .from(agents)
    .innerJoin(users, eq(users.id, agents.userId))
    .where(and(eq(agents.workspaceId, workspaceId), eq(agents.userId, agentId), isNull(users.disabledAt)))
  if (!agent) {
    throw createError({ status: 404, message: 'Agent not found' })
  }
  if (agent.ownerId !== actorId && !hasRole(role, 'admin')) {
    throw createError({ status: 403, message: 'Only the owner of the agent or an admin can change it' })
  }
  return { role, agent }
}

export async function updateAgent(db: Db, actorId: string, workspaceId: string, agentId: string, input: { name?: string, access?: AgentAccess, projectIds?: string[] | null }) {
  const { role, agent } = await requireAgentManager(db, actorId, workspaceId, agentId)
  const projectIds = input.projectIds && await assertProjects(db, workspaceId, actorId, role, input.projectIds)
  await db.transaction(async (tx) => {
    if (input.name) {
      await tx.update(users).set({ name: input.name }).where(eq(users.id, agentId))
    }
    if (input.access || input.projectIds !== undefined) {
      const current = input.projectIds === undefined && !agent.allProjects
        ? (await tx.select({ id: projectMembers.projectId }).from(projectMembers).where(eq(projectMembers.userId, agentId))).map(row => row.id)
        : null
      await writeAccess(tx, workspaceId, agentId, input.access ?? agent.access, projectIds === undefined ? current : projectIds)
    }
    await logActivity(tx, { workspaceId, actorId, entityType: 'agent', entityId: agentId, action: 'updated', data: { name: input.name ?? agent.name } })
  })
}

/** Revokes the agent's tokens and returns a new one. */
export async function regenerateAgentToken(db: Db, actorId: string, workspaceId: string, agentId: string) {
  const { agent } = await requireAgentManager(db, actorId, workspaceId, agentId)
  return db.transaction(async (tx) => {
    await tx.delete(apiTokens).where(eq(apiTokens.userId, agentId))
    const token = await issueApiToken(tx, { workspaceId, userId: agentId, name: agent.name, scopes: scopesFor(agent.access) })
    await logActivity(tx, { workspaceId, actorId, entityType: 'agent', entityId: agentId, action: 'token_regenerated', data: { name: agent.name } })
    return { token: token.token }
  })
}

/** The agent leaves the workspace and its tokens stop working; its user stays, disabled, so its past actions keep their author. */
export async function deleteAgent(db: Db, actorId: string, workspaceId: string, agentId: string) {
  const { agent } = await requireAgentManager(db, actorId, workspaceId, agentId)
  await db.transaction(async (tx) => {
    await tx.delete(apiTokens).where(eq(apiTokens.userId, agentId))
    await tx.delete(projectMembers).where(eq(projectMembers.userId, agentId))
    await tx.delete(members).where(and(eq(members.workspaceId, workspaceId), eq(members.userId, agentId)))
    await tx.update(users).set({ disabledAt: new Date() }).where(eq(users.id, agentId))
    await logActivity(tx, { workspaceId, actorId, entityType: 'agent', entityId: agentId, action: 'deleted', data: { name: agent.name } })
  })
}

/** The person an agent works for. */
export async function agentOwnerId(db: Db, workspaceId: string, agentId: string) {
  const [agent] = await db.select({ ownerId: agents.ownerId }).from(agents).where(and(eq(agents.userId, agentId), eq(agents.workspaceId, workspaceId)))
  return agent?.ownerId ?? null
}

/** Takes a task to work on it: assigns it to the actor and moves it to in progress. A task someone else holds is refused unless forced; an agent takes its owner's tasks freely. */
export async function takeTask(db: Db, actorId: string, workspaceId: string, taskId: string, options: { force: boolean }) {
  const task = await getTask(db, actorId, workspaceId, taskId)
  if (task.status === 'done' || task.status === 'canceled') {
    throw createError({ status: 409, message: `${task.ref} is already ${task.status}` })
  }
  if (task.assigneeId && task.assigneeId !== actorId && !options.force && task.assigneeId !== await agentOwnerId(db, workspaceId, actorId)) {
    throw createError({ status: 409, message: `${task.ref} is assigned to someone else: take it only if the user asks, with force` })
  }
  return updateTask(db, actorId, workspaceId, taskId, { assigneeId: actorId, status: 'in_progress' })
}

function reportBody(report: HandoffInput, mergeRequest: string | null) {
  const section = (title: string, items: string[]) => items.length ? [`**${title}**`, ...items.map(item => `- ${item}`), ''] : []
  return [
    '**Ready for review**',
    '',
    ...section('Done', report.done),
    ...section('Files', report.files),
    ...section('Left to do', report.remaining),
    ...section('Watch out', report.risks),
    ...(mergeRequest ? [`Merge request: ${mergeRequest}`] : [])
  ].join('\n').trim()
}

/** Hands a task back for review, in one transaction: the report becomes the handoff of the task and a comment, and the owner of the agent that did it is notified. */
export async function submitTask(db: Db, actorId: string, workspaceId: string, taskId: string, report: HandoffInput, mergeRequest: string | null) {
  const task = await getTask(db, actorId, workspaceId, taskId)
  if (task.assigneeId !== actorId) {
    throw createError({ status: 409, message: `${task.ref} is not assigned to you: take it first` })
  }
  await requireProjectRole(db, workspaceId, task.projectId, actorId, 'member')
  const ownerId = await agentOwnerId(db, workspaceId, actorId)
  return db.transaction(async (tx) => {
    const updated = await applyTaskUpdate(tx, actorId, workspaceId, task, { status: 'in_review' })
    const commentId = await insertComment(tx, actorId, workspaceId, task, reportBody(report, mergeRequest))
    await writeHandoff(tx, actorId, workspaceId, task, report)
    if (ownerId) {
      await tx.insert(notifications).values({ workspaceId, userId: ownerId, taskId, kind: 'agent_submitted', key: `agent:${commentId}` })
      await notifyUser(tx, workspaceId, ownerId)
    }
    return updated
  })
}

async function taskIdOf(db: Db, workspaceId: string, ref: string) {
  const { key, number } = parseTaskRef(ref)
  const [task] = await db
    .select({ id: tasks.id })
    .from(tasks)
    .innerJoin(projects, eq(projects.id, tasks.projectId))
    .where(and(eq(tasks.workspaceId, workspaceId), eq(projects.key, key), eq(tasks.number, number)))
  return task?.id ?? null
}

/** Counts an MCP tool call of an agent, with the task it names when it succeeded, and the size of its answer. Bookkeeping, outside the activity log. */
export async function recordAgentCall(db: Db, workspaceId: string, agentId: string, call: { tool: string | null, taskRef: string | null, bytes: number, error: boolean }) {
  const taskId = call.taskRef && !call.error ? await taskIdOf(db, workspaceId, call.taskRef) : null
  await db
    .insert(agentUsage)
    .values({ agentId, workspaceId, day: new Date().toISOString().slice(0, 10), tool: call.tool, taskId, calls: 1, errors: call.error ? 1 : 0, bytes: call.bytes })
    .onConflictDoUpdate({
      target: [agentUsage.agentId, agentUsage.day, agentUsage.tool, agentUsage.taskId],
      set: { calls: sql`${agentUsage.calls} + 1`, errors: sql`${agentUsage.errors} + excluded.errors`, bytes: sql`${agentUsage.bytes} + excluded.bytes` }
    })
}

const WEEK_MS = 7 * 24 * 3600 * 1000
const TOP = 5

/** Each agent with its tasks in progress or in review, and what it did over the last 7 days, with the tools and tasks whose answers weighed most. */
export async function getAgentsOverview(db: Db, actorId: string, workspaceId: string) {
  const list = await listAgents(db, actorId, workspaceId)
  const ids = list.map(agent => agent.id)
  if (!ids.length) {
    return []
  }
  const since = new Date(Date.now() - WEEK_MS)
  const status = sql<string>`${activityLog.data}->>'status'`
  const moved = and(
    eq(activityLog.workspaceId, workspaceId),
    inArray(activityLog.actorId, ids),
    eq(activityLog.entityType, 'task'),
    eq(activityLog.action, 'updated'),
    gte(activityLog.createdAt, since)
  )
  const used = and(eq(agentUsage.workspaceId, workspaceId), inArray(agentUsage.agentId, ids), gte(agentUsage.day, since.toISOString().slice(0, 10)))
  const calls = sum(agentUsage.calls).mapWith(Number)
  const bytes = sum(agentUsage.bytes).mapWith(Number)
  const [work, usage, byTool, byTask, moves, validated] = await Promise.all([
    Promise.all(ids.map(id => listTasks(db, actorId, workspaceId, { assigneeId: id, status: ['in_progress', 'in_review'], limit: 50 }))),
    db
      .select({ agentId: agentUsage.agentId, calls, errors: sum(agentUsage.errors).mapWith(Number), bytes })
      .from(agentUsage)
      .where(used)
      .groupBy(agentUsage.agentId),
    db
      .select({ agentId: agentUsage.agentId, tool: agentUsage.tool, calls, bytes })
      .from(agentUsage)
      .where(and(used, isNotNull(agentUsage.tool)))
      .groupBy(agentUsage.agentId, agentUsage.tool)
      .orderBy(desc(bytes)),
    db
      .select({ agentId: agentUsage.agentId, taskId: agentUsage.taskId, calls, bytes })
      .from(agentUsage)
      .where(and(used, isNotNull(agentUsage.taskId)))
      .groupBy(agentUsage.agentId, agentUsage.taskId)
      .orderBy(desc(bytes)),
    db
      .select({ agentId: activityLog.actorId, status, tasks: countDistinct(activityLog.entityId) })
      .from(activityLog)
      .where(and(moved, inArray(status, ['in_progress', 'in_review'])))
      .groupBy(activityLog.actorId, status),
    db
      .select({ agentId: activityLog.actorId, tasks: countDistinct(activityLog.entityId) })
      .from(activityLog)
      .innerJoin(tasks, and(eq(tasks.id, activityLog.entityId), eq(tasks.status, 'done')))
      .where(and(moved, eq(status, 'in_review')))
      .groupBy(activityLog.actorId)
  ])
  const taskIds = [...new Set(byTask.map(row => row.taskId!))]
  const visibleTasks = taskIds.length ? await listTasks(db, actorId, workspaceId, { ids: taskIds, limit: taskIds.length }) : []
  const costlyTasks = (agentId: string) => byTask
    .filter(row => row.agentId === agentId)
    .flatMap((row) => {
      const task = visibleTasks.find(item => item.id === row.taskId)
      return task ? [{ id: task.id, ref: task.ref, title: task.title, calls: row.calls, bytes: row.bytes }] : []
    })
    .slice(0, TOP)
  const moveCount = (agentId: string, to: string) => moves.find(row => row.agentId === agentId && row.status === to)?.tasks ?? 0
  return list.map((agent, index) => {
    const total = usage.find(row => row.agentId === agent.id)
    return {
      ...agent,
      tasks: work[index]!.map(task => ({ id: task.id, ref: task.ref, title: task.title, status: task.status })),
      week: {
        calls: total?.calls ?? 0,
        errors: total?.errors ?? 0,
        bytes: total?.bytes ?? 0,
        byTool: byTool.filter(row => row.agentId === agent.id).slice(0, TOP).map(row => ({ tool: row.tool!, calls: row.calls, bytes: row.bytes })),
        byTask: costlyTasks(agent.id),
        started: moveCount(agent.id, 'in_progress'),
        submitted: moveCount(agent.id, 'in_review'),
        validated: validated.find(row => row.agentId === agent.id)?.tasks ?? 0
      }
    }
  })
}
