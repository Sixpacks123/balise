import { and, asc, eq, inArray, max } from 'drizzle-orm'
import { createError } from 'nuxt/server'
import { fieldValueSchema, type NewField, type UpdateFieldInput } from '#shared/schemas/fields'
import type { FieldValue, FieldValues } from '#shared/schemas/tasks'
import type { Db, Tx } from '../db'
import { customFields, projects, taskFieldValues } from '../db/schema'
import { getProjectRole, requireProjectRole } from './access'
import { logActivity } from './activity'

const columns = {
  id: customFields.id,
  projectId: customFields.projectId,
  name: customFields.name,
  type: customFields.type,
  options: customFields.options,
  position: customFields.position
}

export type CustomField = { [K in keyof typeof columns]: typeof customFields.$inferSelect[K] }

/** Fields of projects the caller already checked access to. */
export function fieldsOf(db: Db | Tx, workspaceId: string, projectIds: string[]) {
  if (!projectIds.length) {
    return Promise.resolve([])
  }
  return db
    .select(columns)
    .from(customFields)
    .where(and(eq(customFields.workspaceId, workspaceId), inArray(customFields.projectId, projectIds)))
    .orderBy(asc(customFields.position))
}

export async function listFields(db: Db, actorId: string, workspaceId: string, projectId: string) {
  await requireProjectRole(db, workspaceId, projectId, actorId, 'viewer')
  return fieldsOf(db, workspaceId, [projectId])
}

/** Field values of tasks, by task id then field id. */
export async function valuesOf(db: Db | Tx, workspaceId: string, taskIds: string[]) {
  const values = new Map<string, Record<string, FieldValue>>()
  if (!taskIds.length) {
    return values
  }
  const rows = await db
    .select({ taskId: taskFieldValues.taskId, fieldId: taskFieldValues.fieldId, value: taskFieldValues.value })
    .from(taskFieldValues)
    .where(and(eq(taskFieldValues.workspaceId, workspaceId), inArray(taskFieldValues.taskId, taskIds)))
  for (const row of rows) {
    values.set(row.taskId, { ...values.get(row.taskId), [row.fieldId]: row.value })
  }
  return values
}

/** A value as people read it: option labels instead of ids, and the member as `member` names them. */
export function readableFieldValue(field: Pick<CustomField, 'type' | 'options'>, value: FieldValue, member: (userId: string) => string | undefined): FieldValue {
  const label = (id: string) => field.options.find(option => option.id === id)?.label ?? id
  switch (field.type) {
    case 'select': return label(String(value))
    case 'multi_select': return (value as string[]).map(label)
    case 'member': return member(String(value)) ?? String(value)
    default: return value
  }
}

/** Checks values against the fields of the project, and returns them parsed. */
export async function parseFieldValues(db: Db | Tx, workspaceId: string, projectId: string, input: FieldValues) {
  const fields = await fieldsOf(db, workspaceId, [projectId])
  const parsed: Record<string, FieldValue | null> = {}
  for (const [fieldId, value] of Object.entries(input)) {
    const field = fields.find(item => item.id === fieldId)
    if (!field) {
      throw createError({ status: 400, message: 'Unknown field for this project' })
    }
    if (value === null || value === '' || (Array.isArray(value) && !value.length)) {
      parsed[fieldId] = null
      continue
    }
    const result = fieldValueSchema(field).safeParse(value)
    if (!result.success) {
      throw createError({ status: 400, message: `Invalid value for field ${field.name}: ${result.error.issues[0]?.message ?? 'wrong type'}` })
    }
    if (field.type === 'member' && !(await getProjectRole(db, workspaceId, projectId, result.data as string))) {
      throw createError({ status: 400, message: `Field ${field.name}: this member has no access to the project` })
    }
    parsed[fieldId] = result.data
  }
  return parsed
}

/** The values that still hold, such as a member who kept access to the project; the others are left out. */
export async function validFieldValues(db: Db | Tx, workspaceId: string, projectId: string, values: FieldValues) {
  const kept: FieldValues = {}
  for (const [fieldId, value] of Object.entries(values)) {
    const parsed = await parseFieldValues(db, workspaceId, projectId, { [fieldId]: value }).catch(() => null)
    Object.assign(kept, parsed)
  }
  return kept
}

/** Writes parsed values: null deletes the value. */
export async function writeFieldValues(tx: Tx, workspaceId: string, taskId: string, values: Record<string, FieldValue | null>) {
  for (const [fieldId, value] of Object.entries(values)) {
    if (value === null) {
      await tx.delete(taskFieldValues).where(and(eq(taskFieldValues.workspaceId, workspaceId), eq(taskFieldValues.taskId, taskId), eq(taskFieldValues.fieldId, fieldId)))
    } else {
      await tx
        .insert(taskFieldValues)
        .values({ workspaceId, taskId, fieldId, value })
        .onConflictDoUpdate({ target: [taskFieldValues.taskId, taskFieldValues.fieldId], set: { value } })
    }
  }
}

async function findField(db: Db | Tx, workspaceId: string, projectId: string, fieldId: string) {
  const [row] = await db
    .select(columns)
    .from(customFields)
    .where(and(eq(customFields.workspaceId, workspaceId), eq(customFields.projectId, projectId), eq(customFields.id, fieldId)))
  if (!row) {
    throw createError({ status: 404, message: 'Field not found' })
  }
  return row
}

async function assertUniqueName(db: Db, workspaceId: string, projectId: string, name: string, fieldId?: string) {
  const fields = await fieldsOf(db, workspaceId, [projectId])
  if (fields.some(field => field.id !== fieldId && field.name.toLowerCase() === name.toLowerCase())) {
    throw createError({ status: 409, message: `A field named ${name} already exists in this project` })
  }
}

function assertOptions(type: CustomField['type'], options: { id: string }[]) {
  if (options.length && type !== 'select' && type !== 'multi_select') {
    throw createError({ status: 400, message: 'Only select fields have options' })
  }
  if (new Set(options.map(option => option.id)).size !== options.length) {
    throw createError({ status: 400, message: 'Option ids must be unique' })
  }
}

async function logFieldChange(tx: Tx, actorId: string, workspaceId: string, projectId: string, data: Record<string, unknown>) {
  const [project] = await tx.select({ key: projects.key }).from(projects).where(and(eq(projects.workspaceId, workspaceId), eq(projects.id, projectId)))
  await logActivity(tx, { workspaceId, actorId, entityType: 'project', entityId: projectId, action: 'updated', data: { key: project!.key, fields: ['customFields'], ...data } })
}

export async function createField(db: Db, actorId: string, workspaceId: string, projectId: string, input: NewField) {
  await requireProjectRole(db, workspaceId, projectId, actorId, 'admin')
  await assertUniqueName(db, workspaceId, projectId, input.name)
  assertOptions(input.type, input.options)
  return db.transaction(async (tx) => {
    const [last] = await tx
      .select({ position: max(customFields.position) })
      .from(customFields)
      .where(and(eq(customFields.workspaceId, workspaceId), eq(customFields.projectId, projectId)))
    const [row] = await tx
      .insert(customFields)
      .values({ workspaceId, projectId, name: input.name, type: input.type, options: input.options, position: (last?.position ?? -1) + 1 })
      .returning(columns)
    await logFieldChange(tx, actorId, workspaceId, projectId, { change: 'field_created', name: input.name })
    return row!
  })
}

/** Removing an option clears it from the tasks that had it. */
export async function updateField(db: Db, actorId: string, workspaceId: string, projectId: string, fieldId: string, input: UpdateFieldInput) {
  await requireProjectRole(db, workspaceId, projectId, actorId, 'admin')
  const before = await findField(db, workspaceId, projectId, fieldId)
  if (input.name) {
    await assertUniqueName(db, workspaceId, projectId, input.name, fieldId)
  }
  if (input.options) {
    assertOptions(before.type, input.options)
  }
  return db.transaction(async (tx) => {
    const [row] = await tx
      .update(customFields)
      .set(input)
      .where(and(eq(customFields.workspaceId, workspaceId), eq(customFields.id, fieldId)))
      .returning(columns)
    const kept = new Set(row!.options.map(option => option.id))
    if (input.options && before.options.some(option => !kept.has(option.id))) {
      const rows = await tx
        .select({ taskId: taskFieldValues.taskId, value: taskFieldValues.value })
        .from(taskFieldValues)
        .where(and(eq(taskFieldValues.workspaceId, workspaceId), eq(taskFieldValues.fieldId, fieldId)))
      for (const { taskId, value } of rows) {
        if (Array.isArray(value)) {
          const next = value.filter(id => kept.has(id))
          if (next.length !== value.length) {
            await writeFieldValues(tx, workspaceId, taskId, { [fieldId]: next.length ? next : null })
          }
        } else if (!kept.has(String(value))) {
          await writeFieldValues(tx, workspaceId, taskId, { [fieldId]: null })
        }
      }
    }
    await logFieldChange(tx, actorId, workspaceId, projectId, { change: 'field_updated', name: row!.name })
    return row!
  })
}

export async function deleteField(db: Db, actorId: string, workspaceId: string, projectId: string, fieldId: string) {
  await requireProjectRole(db, workspaceId, projectId, actorId, 'admin')
  const field = await findField(db, workspaceId, projectId, fieldId)
  await db.transaction(async (tx) => {
    await tx.delete(customFields).where(and(eq(customFields.workspaceId, workspaceId), eq(customFields.id, fieldId)))
    await logFieldChange(tx, actorId, workspaceId, projectId, { change: 'field_deleted', name: field.name })
  })
}
