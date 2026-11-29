import { aliasedTable, and, desc, eq, isNull } from 'drizzle-orm'
import { createError } from 'nuxt/server'
import type {
  AcceptIntakeRequestInput, CreateIntakeFormInput, CreateIntakeRequestInput, IntakeStatus, PublicIntakeInput, UpdateIntakeFormInput
} from '#shared/schemas/intake'
import type { Db } from '../db'
import { intakeForms, intakeRequests, projects, tasks, users, workspaces } from '../db/schema'
import { requireProjectRole, requireRole } from './access'
import { logActivity } from './activity'
import { notify } from './inbox'
import { generateToken } from './secrets'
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
      kind: intakeRequests.kind,
      contactEmail: intakeRequests.contactEmail,
      formId: intakeRequests.formId,
      formTitle: intakeForms.title,
      formProjectId: intakeForms.projectId,
      triagedByName: triager.name,
      triagedAt: intakeRequests.triagedAt,
      projectKey: projects.key,
      taskNumber: tasks.number,
      createdAt: intakeRequests.createdAt
    })
    .from(intakeRequests)
    .leftJoin(author, eq(author.id, intakeRequests.createdById))
    .leftJoin(intakeForms, eq(intakeForms.id, intakeRequests.formId))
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
      .returning({ id: intakeRequests.id, createdById: intakeRequests.createdById })
    if (!claimed) {
      throw createError({ status: 409, message: 'This request was already triaged' })
    }
    const taskId = await insertTask(tx, actorId, workspaceId, task)
    await tx.update(intakeRequests).set({ taskId }).where(and(eq(intakeRequests.workspaceId, workspaceId), eq(intakeRequests.id, requestId)))
    await logActivity(tx, { workspaceId, actorId, entityType: 'intake', entityId: requestId, action: 'accepted', data: { title: request.title } })
    await notify(tx, { workspaceId, actorId, kind: 'intake_decided', userIds: [claimed.createdById], taskId, projectId: input.projectId, intakeRequestId: requestId })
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
      .returning({ id: intakeRequests.id, createdById: intakeRequests.createdById })
    if (!declined) {
      throw createError({ status: 409, message: 'This request was already triaged' })
    }
    await logActivity(tx, { workspaceId, actorId, entityType: 'intake', entityId: requestId, action: 'declined', data: { title: request.title } })
    await notify(tx, { workspaceId, actorId, kind: 'intake_decided', userIds: [declined.createdById], intakeRequestId: requestId })
  })
  return findRequest(db, workspaceId, requestId)
}

const formColumns = {
  id: intakeForms.id,
  projectId: intakeForms.projectId,
  token: intakeForms.token,
  title: intakeForms.title,
  intro: intakeForms.intro,
  enabled: intakeForms.enabled,
  createdAt: intakeForms.createdAt
}

/** The form of a project is managed by its admins, the workspace form by the workspace admins. */
function requireFormAdmin(db: Db, actorId: string, workspaceId: string, projectId: string | null) {
  return projectId ? requireProjectRole(db, workspaceId, projectId, actorId, 'admin') : requireRole(db, workspaceId, actorId, 'admin')
}

async function findForm(db: Db, actorId: string, workspaceId: string, formId: string) {
  await requireRole(db, workspaceId, actorId, 'viewer')
  const [form] = await db.select(formColumns).from(intakeForms).where(and(eq(intakeForms.workspaceId, workspaceId), eq(intakeForms.id, formId)))
  if (!form) {
    throw createError({ status: 404, message: 'Form not found' })
  }
  await requireFormAdmin(db, actorId, workspaceId, form.projectId)
  return form
}

/** The public form of the workspace (no project) or of a project, if there is one. */
export async function getIntakeForm(db: Db, actorId: string, workspaceId: string, projectId: string | null) {
  await requireFormAdmin(db, actorId, workspaceId, projectId)
  const [form] = await db.select(formColumns).from(intakeForms)
    .where(and(eq(intakeForms.workspaceId, workspaceId), projectId ? eq(intakeForms.projectId, projectId) : isNull(intakeForms.projectId)))
  return form ?? null
}

export async function createIntakeForm(db: Db, actorId: string, workspaceId: string, input: CreateIntakeFormInput) {
  await requireFormAdmin(db, actorId, workspaceId, input.projectId)
  const existing = await getIntakeForm(db, actorId, workspaceId, input.projectId)
  if (existing) {
    return existing
  }
  const [owner] = input.projectId
    ? await db.select({ name: projects.name }).from(projects).where(and(eq(projects.workspaceId, workspaceId), eq(projects.id, input.projectId)))
    : await db.select({ name: workspaces.name }).from(workspaces).where(eq(workspaces.id, workspaceId))
  return db.transaction(async (tx) => {
    const [form] = await tx.insert(intakeForms)
      .values({ workspaceId, projectId: input.projectId, token: generateToken('form_'), title: owner!.name, createdById: actorId })
      .returning(formColumns)
    await logActivity(tx, { workspaceId, actorId, entityType: 'intake_form', entityId: form!.id, action: 'created', data: { title: form!.title } })
    return form!
  })
}

export async function updateIntakeForm(db: Db, actorId: string, workspaceId: string, formId: string, input: UpdateIntakeFormInput) {
  await findForm(db, actorId, workspaceId, formId)
  return db.transaction(async (tx) => {
    const [form] = await tx.update(intakeForms).set(input).where(and(eq(intakeForms.workspaceId, workspaceId), eq(intakeForms.id, formId))).returning(formColumns)
    await logActivity(tx, { workspaceId, actorId, entityType: 'intake_form', entityId: formId, action: 'updated', data: { title: form!.title, fields: Object.keys(input) } })
    return form!
  })
}

/** A new link: the previous one stops working. */
export async function renewIntakeFormToken(db: Db, actorId: string, workspaceId: string, formId: string) {
  await findForm(db, actorId, workspaceId, formId)
  return db.transaction(async (tx) => {
    const [form] = await tx.update(intakeForms).set({ token: generateToken('form_') }).where(and(eq(intakeForms.workspaceId, workspaceId), eq(intakeForms.id, formId))).returning(formColumns)
    await logActivity(tx, { workspaceId, actorId, entityType: 'intake_form', entityId: formId, action: 'renewed', data: { title: form!.title } })
    return form!
  })
}

export async function deleteIntakeForm(db: Db, actorId: string, workspaceId: string, formId: string) {
  const form = await findForm(db, actorId, workspaceId, formId)
  await db.transaction(async (tx) => {
    await tx.delete(intakeForms).where(and(eq(intakeForms.workspaceId, workspaceId), eq(intakeForms.id, formId)))
    await logActivity(tx, { workspaceId, actorId, entityType: 'intake_form', entityId: formId, action: 'deleted', data: { title: form.title } })
  })
}

async function enabledForm(db: Db, token: string) {
  const [form] = await db.select({ id: intakeForms.id, workspaceId: intakeForms.workspaceId, title: intakeForms.title, intro: intakeForms.intro })
    .from(intakeForms).where(and(eq(intakeForms.token, token), eq(intakeForms.enabled, true)))
  if (!form) {
    throw createError({ status: 404, message: 'Form not found' })
  }
  return form
}

/** What the public page shows: only the title and introduction the admins wrote. */
export async function getPublicIntakeForm(db: Db, token: string) {
  const { title, intro } = await enabledForm(db, token)
  return { title, intro }
}

/**
 * A request from someone without an account. Returns null when the trap field is filled:
 * the bot gets the same answer as a person, and nothing is stored.
 */
export async function submitPublicIntake(db: Db, token: string, input: PublicIntakeInput) {
  const form = await enabledForm(db, token)
  if (input.website) {
    return null
  }
  const contactEmail = input.email || null
  await db.transaction(async (tx) => {
    const [row] = await tx.insert(intakeRequests)
      .values({ workspaceId: form.workspaceId, formId: form.id, kind: input.kind, title: input.title, description: input.description, contactEmail })
      .returning({ id: intakeRequests.id })
    await logActivity(tx, { workspaceId: form.workspaceId, actorId: null, entityType: 'intake', entityId: row!.id, action: 'created', data: { title: input.title, form: form.title } })
  })
  return { formTitle: form.title, contactEmail }
}
