import { and, desc, eq, inArray, isNull } from 'drizzle-orm'
import { createError } from 'nuxt/server'
import type { ApprovalDecision, ApprovalMode, ApprovalStatus, DecideApprovalInput, RequestApprovalInput } from '#shared/schemas/approvals'
import type { Db, Tx } from '../db'
import { agents, approvalReviewers, approvals, notifications, projects, tasks, users } from '../db/schema'
import { getProjectRole, hasRole, requireProjectRole, requireReader } from './access'
import { logActivity } from './activity'
import { notifyUser } from './notifications'

async function findTask(db: Db | Tx, workspaceId: string, taskId: string) {
  const [task] = await db
    .select({ id: tasks.id, projectId: tasks.projectId, key: projects.key, number: tasks.number, title: tasks.title })
    .from(tasks)
    .innerJoin(projects, eq(projects.id, tasks.projectId))
    .where(and(eq(tasks.workspaceId, workspaceId), eq(tasks.id, taskId), isNull(tasks.deletedAt)))
  if (!task) {
    throw createError({ status: 404, message: 'Task not found' })
  }
  return { ...task, ref: `${task.key}-${task.number}` }
}

async function findApproval(db: Db, workspaceId: string, approvalId: string) {
  const [approval] = await db.select().from(approvals).where(and(eq(approvals.workspaceId, workspaceId), eq(approvals.id, approvalId)))
  if (!approval) {
    throw createError({ status: 404, message: 'Approval not found' })
  }
  return approval
}

function requirePending(approval: { status: ApprovalStatus }) {
  if (approval.status !== 'pending') {
    throw createError({ status: 409, message: `This approval is already ${approval.status}` })
  }
}

/** Approvers are people who can see the project, guests included; agents and the requester are left out. */
async function assertReviewers(db: Db, workspaceId: string, projectId: string, actorId: string, reviewerIds: string[]) {
  if (reviewerIds.includes(actorId)) {
    throw createError({ status: 400, message: 'Ask someone else than yourself' })
  }
  const roles = await Promise.all(reviewerIds.map(userId => getProjectRole(db, workspaceId, projectId, userId)))
  const agentRows = await db.select({ id: agents.userId }).from(agents).where(inArray(agents.userId, reviewerIds))
  if (roles.some(role => !role) || agentRows.length) {
    throw createError({ status: 400, message: 'An approver has no access to this project' })
  }
}

async function insertRequest(tx: Tx, workspaceId: string, taskId: string, requestedById: string | null, input: RequestApprovalInput) {
  const [row] = await tx
    .insert(approvals)
    .values({ workspaceId, taskId, requestedById, message: input.message, mode: input.mode, restartOnChange: input.restartOnChange })
    .returning({ id: approvals.id })
  await tx.insert(approvalReviewers).values(input.reviewerIds.map(userId => ({ workspaceId, approvalId: row!.id, userId })))
  await tx
    .insert(notifications)
    .values(input.reviewerIds.map(userId => ({ workspaceId, userId, taskId, kind: 'approval_requested' as const, key: `approval_requested:${row!.id}` })))
    .onConflictDoNothing()
  await Promise.all(input.reviewerIds.map(userId => notifyUser(tx, workspaceId, userId)))
  return row!.id
}

export async function requestApproval(db: Db, actorId: string, workspaceId: string, taskId: string, input: RequestApprovalInput) {
  const task = await findTask(db, workspaceId, taskId)
  await requireProjectRole(db, workspaceId, task.projectId, actorId, 'member')
  const reviewerIds = [...new Set(input.reviewerIds)]
  await assertReviewers(db, workspaceId, task.projectId, actorId, reviewerIds)
  await db.transaction(async (tx) => {
    const [pending] = await tx
      .select({ id: approvals.id })
      .from(approvals)
      .where(and(eq(approvals.workspaceId, workspaceId), eq(approvals.taskId, taskId), eq(approvals.status, 'pending')))
      .for('update')
    if (pending) {
      throw createError({ status: 409, message: 'An approval is already pending on this task' })
    }
    const approvalId = await insertRequest(tx, workspaceId, taskId, actorId, { ...input, reviewerIds })
    await logActivity(tx, { workspaceId, actorId, entityType: 'task', entityId: taskId, action: 'approval_requested', data: { ref: task.ref, title: task.title, approvalId } })
  })
  return listApprovals(db, actorId, workspaceId, taskId)
}

/** All must approve, or one is enough; a rejection ends an `all` request, and every approver rejecting ends an `any` one. */
export function approvalOutcome(mode: ApprovalMode, decisions: (ApprovalDecision | null)[]): ApprovalStatus {
  const approved = decisions.filter(decision => decision === 'approved').length
  const rejected = decisions.filter(decision => decision === 'rejected').length
  if (mode === 'all') {
    return rejected ? 'rejected' : approved === decisions.length ? 'approved' : 'pending'
  }
  return approved ? 'approved' : rejected === decisions.length ? 'rejected' : 'pending'
}

/** Only a designated approver decides, once. Guests can, without any other right to write. */
export async function decideApproval(db: Db, actorId: string, workspaceId: string, approvalId: string, input: DecideApprovalInput) {
  const approval = await findApproval(db, workspaceId, approvalId)
  const task = await findTask(db, workspaceId, approval.taskId)
  if (!await getProjectRole(db, workspaceId, task.projectId, actorId)) {
    throw createError({ status: 404, message: 'Approval not found' })
  }
  requirePending(approval)
  await db.transaction(async (tx) => {
    const [decided] = await tx
      .update(approvalReviewers)
      .set({ decision: input.decision, comment: input.comment, decidedAt: new Date() })
      .where(and(eq(approvalReviewers.workspaceId, workspaceId), eq(approvalReviewers.approvalId, approvalId), eq(approvalReviewers.userId, actorId), isNull(approvalReviewers.decision)))
      .returning({ userId: approvalReviewers.userId })
    if (!decided) {
      throw createError({ status: 403, message: 'Only an approver who has not decided yet can decide' })
    }
    const reviewers = await tx.select({ decision: approvalReviewers.decision }).from(approvalReviewers).where(eq(approvalReviewers.approvalId, approvalId))
    const status = approvalOutcome(approval.mode, reviewers.map(row => row.decision))
    if (status !== 'pending') {
      await tx.update(approvals).set({ status, resolvedAt: new Date() }).where(and(eq(approvals.id, approvalId), eq(approvals.status, 'pending')))
    }
    await logActivity(tx, { workspaceId, actorId, entityType: 'task', entityId: task.id, action: 'approval_decided', data: { ref: task.ref, title: task.title, approvalId, decision: input.decision, outcome: status } })
    if (approval.requestedById && approval.requestedById !== actorId) {
      await tx
        .insert(notifications)
        .values({ workspaceId, userId: approval.requestedById, taskId: task.id, kind: 'approval_decided', key: `approval_decided:${approvalId}:${actorId}` })
        .onConflictDoNothing()
      await notifyUser(tx, workspaceId, approval.requestedById)
    }
  })
  return listApprovals(db, actorId, workspaceId, task.id)
}

/** The requester or a project admin withdraws a pending request. */
export async function cancelApproval(db: Db, actorId: string, workspaceId: string, approvalId: string) {
  const approval = await findApproval(db, workspaceId, approvalId)
  const task = await findTask(db, workspaceId, approval.taskId)
  const role = await requireProjectRole(db, workspaceId, task.projectId, actorId, 'member')
  if (approval.requestedById !== actorId && !hasRole(role, 'admin')) {
    throw createError({ status: 403, message: 'Only the requester or a project admin can cancel' })
  }
  requirePending(approval)
  await db.transaction(async (tx) => {
    await tx.update(approvals).set({ status: 'canceled', resolvedAt: new Date() }).where(and(eq(approvals.id, approvalId), eq(approvals.status, 'pending')))
    await logActivity(tx, { workspaceId, actorId, entityType: 'task', entityId: task.id, action: 'approval_canceled', data: { ref: task.ref, title: task.title, approvalId } })
  })
  return listApprovals(db, actorId, workspaceId, task.id)
}

/** Approval requests of a task, latest first, with each approver's decision. */
export async function listApprovals(db: Db, actorId: string, workspaceId: string, taskId: string) {
  const task = await findTask(db, workspaceId, taskId)
  await requireProjectRole(db, workspaceId, task.projectId, actorId, 'viewer')
  const rows = await db
    .select({ id: approvals.id, requestedById: approvals.requestedById, requesterName: users.name, message: approvals.message, mode: approvals.mode, restartOnChange: approvals.restartOnChange, status: approvals.status, createdAt: approvals.createdAt, resolvedAt: approvals.resolvedAt })
    .from(approvals)
    .leftJoin(users, eq(users.id, approvals.requestedById))
    .where(and(eq(approvals.workspaceId, workspaceId), eq(approvals.taskId, taskId)))
    .orderBy(desc(approvals.createdAt))
  const reviewers = rows.length
    ? await db
        .select({ approvalId: approvalReviewers.approvalId, userId: approvalReviewers.userId, name: users.name, decision: approvalReviewers.decision, comment: approvalReviewers.comment, decidedAt: approvalReviewers.decidedAt })
        .from(approvalReviewers)
        .innerJoin(users, eq(users.id, approvalReviewers.userId))
        .where(and(eq(approvalReviewers.workspaceId, workspaceId), inArray(approvalReviewers.approvalId, rows.map(row => row.id))))
        .orderBy(users.name)
    : []
  return rows.map(row => ({ ...row, reviewers: reviewers.filter(reviewer => reviewer.approvalId === row.id).map(({ approvalId: _approvalId, ...reviewer }) => reviewer) }))
}

/** Pending requests where the user still has to decide, in the projects they see. */
export async function listPendingApprovals(db: Db, actorId: string, workspaceId: string) {
  const { visible } = await requireReader(db, workspaceId, actorId)
  const rows = await db
    .select({ id: approvals.id, taskId: tasks.id, key: projects.key, number: tasks.number, title: tasks.title, message: approvals.message, requesterName: users.name, createdAt: approvals.createdAt })
    .from(approvalReviewers)
    .innerJoin(approvals, eq(approvals.id, approvalReviewers.approvalId))
    .innerJoin(tasks, and(eq(tasks.id, approvals.taskId), isNull(tasks.deletedAt)))
    .innerJoin(projects, eq(projects.id, tasks.projectId))
    .leftJoin(users, eq(users.id, approvals.requestedById))
    .where(and(
      eq(approvalReviewers.workspaceId, workspaceId),
      eq(approvalReviewers.userId, actorId),
      isNull(approvalReviewers.decision),
      eq(approvals.status, 'pending'),
      visible(tasks.projectId)
    ))
    .orderBy(approvals.createdAt)
  return rows.map(({ key, number, ...row }) => ({ ...row, ref: `${key}-${number}` }))
}

/** The latest request of each task that is not canceled, which decides whether the task may be done. */
export async function latestApprovals(db: Db | Tx, workspaceId: string, taskIds: string[]) {
  if (!taskIds.length) {
    return new Map<string, ApprovalStatus>()
  }
  const rows = await db
    .selectDistinctOn([approvals.taskId], { taskId: approvals.taskId, status: approvals.status })
    .from(approvals)
    .where(and(eq(approvals.workspaceId, workspaceId), inArray(approvals.taskId, taskIds), inArray(approvals.status, ['pending', 'approved', 'rejected'])))
    .orderBy(approvals.taskId, desc(approvals.createdAt))
  return new Map(rows.map(row => [row.taskId, row.status]))
}

/** After a change of the description, an approved request that asks for it is outdated and asked again of the same approvers. */
export async function restartApproval(tx: Tx, actorId: string, workspaceId: string, task: { id: string, ref: string, title: string }) {
  const [latest] = await tx
    .select()
    .from(approvals)
    .where(and(eq(approvals.workspaceId, workspaceId), eq(approvals.taskId, task.id), inArray(approvals.status, ['pending', 'approved', 'rejected'])))
    .orderBy(desc(approvals.createdAt))
    .limit(1)
  if (!latest || latest.status !== 'approved' || !latest.restartOnChange) {
    return
  }
  const reviewers = await tx.select({ userId: approvalReviewers.userId }).from(approvalReviewers).where(eq(approvalReviewers.approvalId, latest.id))
  await tx.update(approvals).set({ status: 'outdated' }).where(eq(approvals.id, latest.id))
  const approvalId = await insertRequest(tx, workspaceId, task.id, latest.requestedById, { ...latest, reviewerIds: reviewers.map(row => row.userId) })
  await logActivity(tx, { workspaceId, actorId, entityType: 'task', entityId: task.id, action: 'approval_restarted', data: { ref: task.ref, title: task.title, approvalId } })
}
