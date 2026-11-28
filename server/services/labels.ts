import { and, asc, eq, inArray } from 'drizzle-orm'
import { createError } from 'nuxt/server'
import type { CreateLabelInput } from '#shared/schemas/tasks'
import type { Db } from '../db'
import { labels } from '../db/schema'
import { requireRole } from './access'
import { logActivity } from './activity'

const columns = { id: labels.id, name: labels.name, color: labels.color }

/** Rejects the label ids that are not in the workspace. */
export async function assertLabels(db: Db, workspaceId: string, labelIds: string[] | undefined) {
  const ids = [...new Set(labelIds ?? [])]
  if (!ids.length) {
    return
  }
  const found = await db.select({ id: labels.id }).from(labels).where(and(eq(labels.workspaceId, workspaceId), inArray(labels.id, ids)))
  if (found.length !== ids.length) {
    throw createError({ status: 400, message: 'Unknown label' })
  }
}

export async function listLabels(db: Db, actorId: string, workspaceId: string) {
  await requireRole(db, workspaceId, actorId, 'viewer')
  return db.select(columns).from(labels).where(eq(labels.workspaceId, workspaceId)).orderBy(asc(labels.name))
}

export async function createLabel(db: Db, actorId: string, workspaceId: string, input: CreateLabelInput) {
  await requireRole(db, workspaceId, actorId, 'member')
  const label = await db.transaction(async (tx) => {
    const [row] = await tx.insert(labels).values({ workspaceId, ...input }).onConflictDoNothing().returning(columns)
    if (row) {
      await logActivity(tx, { workspaceId, actorId, entityType: 'label', entityId: row.id, action: 'created', data: { name: row.name } })
    }
    return row
  })
  if (!label) {
    throw createError({ status: 409, message: `Label ${input.name} already exists` })
  }
  return label
}

export async function deleteLabel(db: Db, actorId: string, workspaceId: string, labelId: string) {
  await requireRole(db, workspaceId, actorId, 'admin')
  await db.transaction(async (tx) => {
    const [row] = await tx.delete(labels).where(and(eq(labels.workspaceId, workspaceId), eq(labels.id, labelId))).returning(columns)
    if (!row) {
      throw createError({ status: 404, message: 'Label not found' })
    }
    await logActivity(tx, { workspaceId, actorId, entityType: 'label', entityId: row.id, action: 'deleted', data: { name: row.name } })
  })
}
