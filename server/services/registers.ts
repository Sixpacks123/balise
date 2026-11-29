import { and, asc, desc, eq, inArray, isNull, sql } from 'drizzle-orm'
import { createError } from 'nuxt/server'
import { riskCriticality, type CreateDecisionInput, type CreateRiskInput, type UpdateDecisionInput, type UpdateRiskInput } from '#shared/schemas/registers'
import type { Db, Tx } from '../db'
import { decisions, decisionTasks, milestones, projects, releases, risks, tasks } from '../db/schema'
import { getMemberRole, requireProjectRole, type Role } from './access'
import { logActivity } from './activity'
import { createTask } from './tasks'

const riskColumns = {
  id: risks.id,
  projectId: risks.projectId,
  title: risks.title,
  description: risks.description,
  probability: risks.probability,
  impact: risks.impact,
  ownerId: risks.ownerId,
  mitigation: risks.mitigation,
  mitigationTaskId: risks.mitigationTaskId,
  status: risks.status,
  reviewDate: risks.reviewDate,
  milestoneId: risks.milestoneId,
  releaseId: risks.releaseId,
  createdAt: risks.createdAt,
  updatedAt: risks.updatedAt
}

const decisionColumns = {
  id: decisions.id,
  projectId: decisions.projectId,
  title: decisions.title,
  context: decisions.context,
  decision: decisions.decision,
  decidedOn: decisions.decidedOn,
  deciderId: decisions.deciderId,
  status: decisions.status,
  supersededById: decisions.supersededById,
  createdAt: decisions.createdAt,
  updatedAt: decisions.updatedAt
}

type RiskRow = { [K in keyof typeof riskColumns]: typeof risks.$inferSelect[K] }

function notFound(name: string): never {
  throw createError({ status: 404, message: `${name} not found` })
}

/** Role on the project of a risk or decision, which answers 404 when the actor cannot see it. */
async function requireOnEntry(db: Db, actorId: string, workspaceId: string, table: typeof risks | typeof decisions, id: string, minimum: Role) {
  const [row] = await db.select({ projectId: table.projectId }).from(table).where(and(eq(table.workspaceId, workspaceId), eq(table.id, id)))
  if (!row) {
    notFound(table === risks ? 'Risk' : 'Decision')
  }
  await requireProjectRole(db, workspaceId, row.projectId, actorId, minimum)
  return row.projectId
}

async function assertMember(db: Db, workspaceId: string, userId: string | null | undefined) {
  if (userId && !await getMemberRole(db, workspaceId, userId)) {
    throw createError({ status: 400, message: 'Unknown member' })
  }
}

async function assertInProject(db: Db, workspaceId: string, projectId: string, table: typeof milestones | typeof releases | typeof decisions, id: string | null | undefined, name: string) {
  if (!id) {
    return
  }
  const [row] = await db.select({ id: table.id }).from(table).where(and(eq(table.workspaceId, workspaceId), eq(table.projectId, projectId), eq(table.id, id)))
  if (!row) {
    throw createError({ status: 400, message: `Unknown ${name} in this project` })
  }
}

async function assertRiskLinks(db: Db, workspaceId: string, projectId: string, input: UpdateRiskInput) {
  await assertMember(db, workspaceId, input.ownerId)
  await assertInProject(db, workspaceId, projectId, milestones, input.milestoneId, 'milestone')
  await assertInProject(db, workspaceId, projectId, releases, input.releaseId, 'release')
}

function withCriticality<T extends RiskRow>(risk: T) {
  return { ...risk, criticality: riskCriticality(risk) }
}

export async function listRisks(db: Db, actorId: string, workspaceId: string, projectId: string) {
  await requireProjectRole(db, workspaceId, projectId, actorId, 'viewer')
  const rows = await db
    .select({ ...riskColumns, mitigationTaskRef: projects.key, mitigationTaskNumber: tasks.number })
    .from(risks)
    .leftJoin(tasks, and(eq(tasks.id, risks.mitigationTaskId), isNull(tasks.deletedAt)))
    .leftJoin(projects, eq(projects.id, tasks.projectId))
    .where(and(eq(risks.workspaceId, workspaceId), eq(risks.projectId, projectId)))
    .orderBy(asc(risks.createdAt))
  return rows.map(({ mitigationTaskRef, mitigationTaskNumber, ...risk }) => ({
    ...withCriticality(risk),
    mitigationTaskRef: mitigationTaskRef && mitigationTaskNumber ? `${mitigationTaskRef}-${mitigationTaskNumber}` : null
  }))
}

export async function createRisk(db: Db, actorId: string, workspaceId: string, input: CreateRiskInput) {
  await requireProjectRole(db, workspaceId, input.projectId, actorId, 'member')
  await assertRiskLinks(db, workspaceId, input.projectId, input)
  return db.transaction(async (tx) => {
    const [row] = await tx.insert(risks).values({ ...input, workspaceId, createdById: actorId }).returning(riskColumns)
    await logActivity(tx, { workspaceId, actorId, entityType: 'risk', entityId: row!.id, action: 'created', data: { title: row!.title } })
    return withCriticality(row!)
  })
}

async function saveRisk(tx: Tx, actorId: string, workspaceId: string, riskId: string, values: Partial<typeof risks.$inferInsert>, fields: string[]) {
  const [row] = await tx
    .update(risks)
    .set({ ...values, updatedAt: new Date() })
    .where(and(eq(risks.workspaceId, workspaceId), eq(risks.id, riskId)))
    .returning(riskColumns)
  if (!row) {
    notFound('Risk')
  }
  await logActivity(tx, { workspaceId, actorId, entityType: 'risk', entityId: riskId, action: 'updated', data: { title: row.title, fields } })
  return withCriticality(row)
}

export async function updateRisk(db: Db, actorId: string, workspaceId: string, riskId: string, input: UpdateRiskInput) {
  const projectId = await requireOnEntry(db, actorId, workspaceId, risks, riskId, 'member')
  await assertRiskLinks(db, workspaceId, projectId, input)
  return db.transaction(tx => saveRisk(tx, actorId, workspaceId, riskId, input, Object.keys(input)))
}

/** Turns the mitigation of a risk into a task of its project, assigned to the owner of the risk and linked to it. */
export async function createRiskTask(db: Db, actorId: string, workspaceId: string, riskId: string) {
  await requireOnEntry(db, actorId, workspaceId, risks, riskId, 'member')
  const [risk] = await db.select(riskColumns).from(risks).where(and(eq(risks.workspaceId, workspaceId), eq(risks.id, riskId)))
  if (!risk) {
    notFound('Risk')
  }
  if (risk.mitigationTaskId) {
    throw createError({ status: 409, message: 'This risk already has a mitigation task' })
  }
  const [firstLine = '', ...rest] = risk.mitigation.trim().split('\n')
  if (!firstLine.trim()) {
    throw createError({ status: 400, message: 'Write the mitigation of the risk first' })
  }
  const task = await createTask(db, actorId, workspaceId, {
    projectId: risk.projectId,
    parentId: null,
    title: firstLine.trim().slice(0, 200),
    description: rest.join('\n').trim(),
    status: 'todo',
    priority: riskCriticality(risk) === 'high' ? 'high' : 'none',
    assigneeId: risk.ownerId,
    dueDate: risk.reviewDate,
    recurrence: null,
    labelIds: [],
    milestoneId: risk.milestoneId,
    cycleId: null,
    releaseIds: []
  })
  const updated = await db.transaction(tx => saveRisk(tx, actorId, workspaceId, riskId, { mitigationTaskId: task.id }, ['mitigationTaskId']))
  return { ...updated, mitigationTaskRef: task.ref }
}

export async function deleteRisk(db: Db, actorId: string, workspaceId: string, riskId: string) {
  await requireOnEntry(db, actorId, workspaceId, risks, riskId, 'member')
  await db.transaction(async (tx) => {
    const [row] = await tx.delete(risks).where(and(eq(risks.workspaceId, workspaceId), eq(risks.id, riskId))).returning({ title: risks.title })
    if (!row) {
      notFound('Risk')
    }
    await logActivity(tx, { workspaceId, actorId, entityType: 'risk', entityId: riskId, action: 'deleted', data: { title: row.title } })
  })
}

export async function listDecisions(db: Db, actorId: string, workspaceId: string, projectId: string) {
  await requireProjectRole(db, workspaceId, projectId, actorId, 'viewer')
  const [rows, links] = await Promise.all([
    db
      .select(decisionColumns)
      .from(decisions)
      .where(and(eq(decisions.workspaceId, workspaceId), eq(decisions.projectId, projectId)))
      .orderBy(sql`${decisions.decidedOn} desc nulls last`, desc(decisions.createdAt)),
    db
      .select({ decisionId: decisionTasks.decisionId, id: tasks.id, key: projects.key, number: tasks.number, title: tasks.title, status: tasks.status })
      .from(decisionTasks)
      .innerJoin(tasks, and(eq(tasks.id, decisionTasks.taskId), isNull(tasks.deletedAt)))
      .innerJoin(projects, eq(projects.id, tasks.projectId))
      .where(and(eq(decisionTasks.workspaceId, workspaceId), eq(tasks.projectId, projectId)))
      .orderBy(asc(tasks.number))
  ])
  return rows.map(decision => ({
    ...decision,
    tasks: links.filter(link => link.decisionId === decision.id).map(({ key, number, id, title, status }) => ({ id, ref: `${key}-${number}`, title, status }))
  }))
}

async function assertDecisionLinks(db: Db, workspaceId: string, projectId: string, input: UpdateDecisionInput, decisionId?: string) {
  await assertMember(db, workspaceId, input.deciderId)
  if (input.supersededById && input.supersededById === decisionId) {
    throw createError({ status: 400, message: 'A decision cannot replace itself' })
  }
  await assertInProject(db, workspaceId, projectId, decisions, input.supersededById, 'decision')
  const ids = [...new Set(input.taskIds ?? [])]
  if (ids.length) {
    const found = await db.select({ id: tasks.id }).from(tasks).where(and(eq(tasks.workspaceId, workspaceId), eq(tasks.projectId, projectId), inArray(tasks.id, ids), isNull(tasks.deletedAt)))
    if (found.length !== ids.length) {
      throw createError({ status: 400, message: 'Unknown task in this project' })
    }
  }
}

async function setDecisionTasks(tx: Tx, workspaceId: string, decisionId: string, taskIds: string[]) {
  await tx.delete(decisionTasks).where(and(eq(decisionTasks.workspaceId, workspaceId), eq(decisionTasks.decisionId, decisionId)))
  const ids = [...new Set(taskIds)]
  if (ids.length) {
    await tx.insert(decisionTasks).values(ids.map(taskId => ({ workspaceId, decisionId, taskId })))
  }
}

/** A decision replaced by another one is superseded. */
function decisionValues<T extends UpdateDecisionInput>(input: T) {
  const { taskIds: _, ...fields } = input
  return fields.supersededById ? { ...fields, status: 'superseded' as const } : fields
}

export async function createDecision(db: Db, actorId: string, workspaceId: string, input: CreateDecisionInput) {
  await requireProjectRole(db, workspaceId, input.projectId, actorId, 'member')
  await assertDecisionLinks(db, workspaceId, input.projectId, input)
  const id = await db.transaction(async (tx) => {
    const [row] = await tx.insert(decisions).values({ ...decisionValues(input), workspaceId, createdById: actorId }).returning(decisionColumns)
    await setDecisionTasks(tx, workspaceId, row!.id, input.taskIds)
    await logActivity(tx, { workspaceId, actorId, entityType: 'decision', entityId: row!.id, action: 'created', data: { title: row!.title } })
    return row!.id
  })
  return getDecision(db, actorId, workspaceId, input.projectId, id)
}

export async function updateDecision(db: Db, actorId: string, workspaceId: string, decisionId: string, input: UpdateDecisionInput) {
  const projectId = await requireOnEntry(db, actorId, workspaceId, decisions, decisionId, 'member')
  await assertDecisionLinks(db, workspaceId, projectId, input, decisionId)
  await db.transaction(async (tx) => {
    const values = decisionValues(input)
    const [row] = await tx
      .update(decisions)
      .set({ ...values, ...(values.status && values.status !== 'superseded' ? { supersededById: null } : {}), updatedAt: new Date() })
      .where(and(eq(decisions.workspaceId, workspaceId), eq(decisions.id, decisionId)))
      .returning({ title: decisions.title })
    if (!row) {
      notFound('Decision')
    }
    if (input.taskIds) {
      await setDecisionTasks(tx, workspaceId, decisionId, input.taskIds)
    }
    await logActivity(tx, { workspaceId, actorId, entityType: 'decision', entityId: decisionId, action: 'updated', data: { title: row.title, fields: Object.keys(input) } })
  })
  return getDecision(db, actorId, workspaceId, projectId, decisionId)
}

async function getDecision(db: Db, actorId: string, workspaceId: string, projectId: string, decisionId: string) {
  const decision = (await listDecisions(db, actorId, workspaceId, projectId)).find(row => row.id === decisionId)
  return decision ?? notFound('Decision')
}

export async function deleteDecision(db: Db, actorId: string, workspaceId: string, decisionId: string) {
  await requireOnEntry(db, actorId, workspaceId, decisions, decisionId, 'member')
  await db.transaction(async (tx) => {
    const [row] = await tx.delete(decisions).where(and(eq(decisions.workspaceId, workspaceId), eq(decisions.id, decisionId))).returning({ title: decisions.title })
    if (!row) {
      notFound('Decision')
    }
    await logActivity(tx, { workspaceId, actorId, entityType: 'decision', entityId: decisionId, action: 'deleted', data: { title: row.title } })
  })
}
