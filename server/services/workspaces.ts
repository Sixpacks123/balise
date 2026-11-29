import { randomBytes } from 'node:crypto'
import { and, asc, eq } from 'drizzle-orm'
import { createError } from 'nuxt/server'
import type { CreateWorkspaceInput } from '#shared/schemas/workspaces'
import type { Db } from '../db'
import { members, workspaces } from '../db/schema'
import { getMemberRole, requireRole } from './access'
import { logActivity } from './activity'
import { insertDefaultTaskTemplates } from './templates'

function slugify(name: string) {
  const base = name.normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
  return `${base || 'workspace'}-${randomBytes(3).toString('hex')}`
}

export async function listWorkspacesForUser(db: Db, userId: string) {
  return db
    .select({ id: workspaces.id, name: workspaces.name, slug: workspaces.slug, role: members.role })
    .from(members)
    .innerJoin(workspaces, eq(workspaces.id, members.workspaceId))
    .where(eq(members.userId, userId))
    .orderBy(asc(workspaces.name))
}

export async function createWorkspace(db: Db, userId: string, input: CreateWorkspaceInput) {
  return db.transaction(async (tx) => {
    const [workspace] = await tx.insert(workspaces).values({ name: input.name, slug: slugify(input.name) }).returning()
    await tx.insert(members).values({ workspaceId: workspace!.id, userId, role: 'owner' })
    await insertDefaultTaskTemplates(tx, workspace!.id, input.locale)
    await logActivity(tx, { workspaceId: workspace!.id, actorId: userId, entityType: 'workspace', entityId: workspace!.id, action: 'created', data: { name: input.name } })
    return { id: workspace!.id, name: workspace!.name, slug: workspace!.slug, role: 'owner' as const }
  })
}

export async function renameWorkspace(db: Db, actorId: string, workspaceId: string, input: { name: string }) {
  await requireRole(db, workspaceId, actorId, 'admin')
  return db.transaction(async (tx) => {
    const [workspace] = await tx.update(workspaces).set({ name: input.name }).where(eq(workspaces.id, workspaceId)).returning({ id: workspaces.id, name: workspaces.name })
    await logActivity(tx, { workspaceId, actorId, entityType: 'workspace', entityId: workspaceId, action: 'renamed', data: { name: input.name } })
    return workspace!
  })
}

export async function transferOwnership(db: Db, actorId: string, workspaceId: string, input: { userId: string }) {
  await requireRole(db, workspaceId, actorId, 'owner')
  if (input.userId === actorId) {
    throw createError({ status: 409, message: 'You already own this workspace' })
  }
  if (!(await getMemberRole(db, workspaceId, input.userId))) {
    throw createError({ status: 404, message: 'Member not found' })
  }
  await db.transaction(async (tx) => {
    await tx.update(members).set({ role: 'owner' }).where(and(eq(members.workspaceId, workspaceId), eq(members.userId, input.userId)))
    await tx.update(members).set({ role: 'admin' }).where(and(eq(members.workspaceId, workspaceId), eq(members.userId, actorId)))
    await logActivity(tx, { workspaceId, actorId, entityType: 'member', entityId: input.userId, action: 'ownership_transferred' })
  })
}

export async function deleteWorkspace(db: Db, actorId: string, workspaceId: string) {
  await requireRole(db, workspaceId, actorId, 'owner')
  await db.transaction(async (tx) => {
    await logActivity(tx, { workspaceId, actorId, entityType: 'workspace', entityId: workspaceId, action: 'deleted' })
    await tx.delete(workspaces).where(eq(workspaces.id, workspaceId))
  })
}
