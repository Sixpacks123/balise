import { aliasedTable, and, desc, eq } from 'drizzle-orm'
import { createError } from 'nuxt/server'
import type { AcceptIntakeRequestInput, CreateIntakeRequestInput, IntakeStatus } from '#shared/schemas/intake'
import type { Db } from '../db'
import { intakeRequests, projects, tasks, users } from '../db/schema'
import { requireRole } from './access'
import { logActivity } from './activity'
import { assertNewTask, insertTask } from './tasks'

const author = aliasedTable(users, 'author')
const triager = aliasedTable(users, 'triager')

function selectRequests(db: Db, workspaceId: string) {
  return db
    .select({
      id: intakeRequests.id,
      title: intakeRequests.title,
      description: intakeRequests.description,
      status: intakeRequests.status,
      createdById: intakeRequests.createdById,
      authorName: author.name,
      triagedByName: triager.name,
      triagedAt: intakeRequests.triagedAt,
      projectKey: projects.key,
      taskNumber: tasks.number,
      createdAt: intakeRequests.createdAt
    })
    .from(intakeRequests)
    .leftJoin(author, eq(author.id, intakeRequests.createdById))
    .leftJoin(triager, eq(triager.id, intakeRequests.triagedById))
    .leftJoin(tasks, and(eq(tasks.id, intakeRequests.taskId), eq(tasks.workspaceId, workspaceId)))
    .leftJoin(projects, eq(projects.id, tasks.projectId))
    .$dynamic()
}

type RequestRow = Awaited<ReturnType<ReturnType<typeof selectRequests>['execute']>>[number]

function withTaskRef({ projectKey, taskNumber, ...row }: RequestRow) {
  return { ...row, taskRef: projectKey && taskNumber ? `${projectKey}-${taskNumber}` : null }
}

/** Guests only see the requests they made. */
export async function listIntakeRequests(db: Db, actorId: string, workspaceId: string, query: { status: IntakeStatus }) {
  const role = await requireRole(db, workspaceId, actorId, 'viewer')
  const rows = await selectRequests(db, workspaceId)
    .where(and(
      eq(intakeRequests.workspaceId, workspaceId),
      eq(intakeRequests.status, query.status),
      role === 'guest' ? eq(intakeRequests.createdById, actorId) : undefined
    ))
    .orderBy(desc(intakeRequests.createdAt))
    .limit(200)
  return rows.map(withTaskRef)
}

async function findRequest(db: Db, workspaceId: string, requestId: string) {
  const [row] = await selectRequests(db, workspaceId).where(and(eq(intakeRequests.workspaceId, workspaceId), eq(intakeRequests.id, requestId)))
  if (!row) {
    throw createError({ status: 404, message: 'Request not found' })
  }
  return withTaskRef(row)
}

export async function createIntakeRequest(db: Db, actorId: string, workspaceId: string, input: CreateIntakeRequestInput) {
  await requireRole(db, workspaceId, actorId, 'guest')
  const id = await db.transaction(async (tx) => {
    const [row] = await tx.insert(intakeRequests).values({ ...input, workspaceId, createdById: actorId }).returning({ id: intakeRequests.id })
    await logActivity(tx, { workspaceId, actorId, entityType: 'intake', entityId: row!.id, action: 'created', data: { title: input.title } })
    return row!.id
  })
  return findRequest(db, workspaceId, id)
}

async function pending(db: Db, workspaceId: string, requestId: string) {
  const request = await findRequest(db, workspaceId, requestId)
  if (request.status !== 'pending') {
    throw createError({ status: 409, message: 'This request was already triaged' })
  }
  return request
}

const stillPending = (workspaceId: string, requestId: string) =>
  and(eq(intakeRequests.workspaceId, workspaceId), eq(intakeRequests.id, requestId), eq(intakeRequests.status, 'pending'))

/** Creates a task from the request in the chosen project. */
export async function acceptIntakeRequest(db: Db, actorId: string, workspaceId: string, requestId: string, input: AcceptIntakeRequestInput) {
  await requireRole(db, workspaceId, actorId, 'member')
  const request = await pending(db, workspaceId, requestId)
  const task = {
    ...input,
    parentId: null,
    title: request.title,
    description: request.description,
    dueDate: null,
    recurrence: null,
    labelIds: [],
    milestoneId: null,
    cycleId: null,
    releaseIds: []
  }
  await assertNewTask(db, actorId, workspaceId, task)
  await db.transaction(async (tx) => {
    const [claimed] = await tx
      .update(intakeRequests)
      .set({ status: 'accepted', triagedById: actorId, triagedAt: new Date() })
      .where(stillPending(workspaceId, requestId))
      .returning({ id: intakeRequests.id })
    if (!claimed) {
      throw createError({ status: 409, message: 'This request was already triaged' })
    }
    const taskId = await insertTask(tx, actorId, workspaceId, task)
    await tx.update(intakeRequests).set({ taskId }).where(and(eq(intakeRequests.workspaceId, workspaceId), eq(intakeRequests.id, requestId)))
    await logActivity(tx, { workspaceId, actorId, entityType: 'intake', entityId: requestId, action: 'accepted', data: { title: request.title } })
  })
  return findRequest(db, workspaceId, requestId)
}

export async function declineIntakeRequest(db: Db, actorId: string, workspaceId: string, requestId: string) {
  await requireRole(db, workspaceId, actorId, 'member')
  const request = await pending(db, workspaceId, requestId)
  await db.transaction(async (tx) => {
    const [declined] = await tx
      .update(intakeRequests)
      .set({ status: 'declined', triagedById: actorId, triagedAt: new Date() })
      .where(stillPending(workspaceId, requestId))
      .returning({ id: intakeRequests.id })
    if (!declined) {
      throw createError({ status: 409, message: 'This request was already triaged' })
    }
    await logActivity(tx, { workspaceId, actorId, entityType: 'intake', entityId: requestId, action: 'declined', data: { title: request.title } })
  })
  return findRequest(db, workspaceId, requestId)
}
