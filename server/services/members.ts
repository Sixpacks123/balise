import { and, asc, count, eq } from 'drizzle-orm'
import { createError } from 'nuxt/server'
import type { Db } from '../db'
import { members, users } from '../db/schema'
import { requireRole, type Role } from './access'
import { logActivity } from './activity'
import { findUserByEmail } from './users'

export async function listMembers(db: Db, actorId: string, workspaceId: string) {
  await requireRole(db, workspaceId, actorId, 'viewer')
  return db
    .select({ userId: users.id, name: users.name, email: users.email, role: members.role })
    .from(members)
    .innerJoin(users, eq(users.id, members.userId))
    .where(eq(members.workspaceId, workspaceId))
    .orderBy(asc(users.name))
}

export async function addMember(db: Db, actorId: string, workspaceId: string, input: { email: string, role: Role }) {
  const actorRole = await requireRole(db, workspaceId, actorId, 'admin')
  if (input.role === 'owner' && actorRole !== 'owner') {
    throw createError({ status: 403, message: 'Only an owner can add an owner' })
  }
  const user = await findUserByEmail(db, input.email)
  if (!user) {
    throw createError({ status: 404, message: 'No user with this email' })
  }
  const member = await db.transaction(async (tx) => {
    const [row] = await tx.insert(members).values({ workspaceId, userId: user.id, role: input.role }).onConflictDoNothing().returning()
    if (row) {
      await logActivity(tx, { workspaceId, actorId, entityType: 'member', entityId: user.id, action: 'added', data: { role: row.role } })
    }
    return row
  })
  if (!member) {
    throw createError({ status: 409, message: 'Already a member' })
  }
  return { userId: user.id, name: user.name, email: user.email, role: member.role }
}

async function getTargetRole(db: Db, workspaceId: string, userId: string) {
  const member = await db.query.members.findFirst({
    columns: { role: true },
    where: and(eq(members.workspaceId, workspaceId), eq(members.userId, userId))
  })
  if (!member) {
    throw createError({ status: 404, message: 'Member not found' })
  }
  return member.role
}

async function assertNotLastOwner(db: Db, workspaceId: string) {
  const [row] = await db.select({ owners: count() }).from(members).where(and(eq(members.workspaceId, workspaceId), eq(members.role, 'owner')))
  if (row!.owners <= 1) {
    throw createError({ status: 409, message: 'A workspace needs at least one owner' })
  }
}

export async function updateMemberRole(db: Db, actorId: string, workspaceId: string, userId: string, role: Role) {
  const actorRole = await requireRole(db, workspaceId, actorId, 'admin')
  const targetRole = await getTargetRole(db, workspaceId, userId)
  if ((targetRole === 'owner' || role === 'owner') && actorRole !== 'owner') {
    throw createError({ status: 403, message: 'Only an owner can change owners' })
  }
  if (targetRole === 'owner' && role !== 'owner') {
    await assertNotLastOwner(db, workspaceId)
  }
  await db.transaction(async (tx) => {
    await tx.update(members).set({ role }).where(and(eq(members.workspaceId, workspaceId), eq(members.userId, userId)))
    await logActivity(tx, { workspaceId, actorId, entityType: 'member', entityId: userId, action: 'role_changed', data: { from: targetRole, to: role } })
  })
  return { userId, role }
}

export async function removeMember(db: Db, actorId: string, workspaceId: string, userId: string) {
  const actorRole = await requireRole(db, workspaceId, actorId, actorId === userId ? 'viewer' : 'admin')
  const targetRole = await getTargetRole(db, workspaceId, userId)
  if (targetRole === 'owner') {
    if (actorRole !== 'owner') {
      throw createError({ status: 403, message: 'Only an owner can remove an owner' })
    }
    await assertNotLastOwner(db, workspaceId)
  }
  await db.transaction(async (tx) => {
    await tx.delete(members).where(and(eq(members.workspaceId, workspaceId), eq(members.userId, userId)))
    await logActivity(tx, { workspaceId, actorId, entityType: 'member', entityId: userId, action: 'removed' })
  })
}
