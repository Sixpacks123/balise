import { and, asc, count, eq, inArray, isNotNull } from 'drizzle-orm'
import { createError } from 'nuxt/server'
import type { Db, Tx } from '../db'
import { agents, guestProjects, members, projectMembers, projects, users } from '../db/schema'
import { requireRole, type Role } from './access'
import { logActivity } from './activity'
import { findUserByEmail } from './users'

export async function listMembers(db: Db, actorId: string, workspaceId: string) {
  await requireRole(db, workspaceId, actorId, 'viewer')
  const [rows, grants] = await Promise.all([
    db
      .select({ userId: users.id, name: users.name, email: users.email, role: members.role, agent: isNotNull(agents.userId).mapWith(Boolean) })
      .from(members)
      .innerJoin(users, eq(users.id, members.userId))
      .leftJoin(agents, eq(agents.userId, users.id))
      .where(eq(members.workspaceId, workspaceId))
      .orderBy(asc(users.name)),
    db.select({ userId: guestProjects.userId, projectId: guestProjects.projectId }).from(guestProjects).where(eq(guestProjects.workspaceId, workspaceId))
  ])
  return rows.map(row => ({
    ...row,
    projectIds: row.role === 'guest' ? grants.filter(grant => grant.userId === row.userId).map(grant => grant.projectId) : []
  }))
}

/** Checks the projects given to a guest: they only apply to guests and must belong to the workspace. */
export async function assertGuestProjects(db: Db, workspaceId: string, role: Role, projectIds: string[]) {
  const unique = [...new Set(projectIds)]
  if (unique.length && role !== 'guest') {
    throw createError({ status: 400, message: 'Only guests are limited to projects' })
  }
  if (unique.length) {
    const found = await db.select({ id: projects.id }).from(projects).where(and(eq(projects.workspaceId, workspaceId), inArray(projects.id, unique)))
    if (found.length !== unique.length) {
      throw createError({ status: 400, message: 'Unknown project' })
    }
  }
  return unique
}

export async function writeGuestProjects(tx: Db | Tx, workspaceId: string, userId: string, projectIds: string[]) {
  await tx.delete(guestProjects).where(and(eq(guestProjects.workspaceId, workspaceId), eq(guestProjects.userId, userId)))
  if (projectIds.length) {
    await tx.insert(guestProjects).values(projectIds.map(projectId => ({ workspaceId, userId, projectId })))
  }
}

export async function addMember(db: Db, actorId: string, workspaceId: string, input: { email: string, role: Role, projectIds?: string[] }) {
  const actorRole = await requireRole(db, workspaceId, actorId, 'admin')
  if (input.role === 'owner' && actorRole !== 'owner') {
    throw createError({ status: 403, message: 'Only an owner can add an owner' })
  }
  const projectIds = await assertGuestProjects(db, workspaceId, input.role, input.projectIds ?? [])
  const user = await findUserByEmail(db, input.email)
  // An unverified address may belong to someone else: its account only joins through an invitation link.
  if (!user?.emailVerifiedAt) {
    throw createError({ status: 404, message: 'No user with a verified email' })
  }
  const member = await db.transaction(async (tx) => {
    const [row] = await tx.insert(members).values({ workspaceId, userId: user.id, role: input.role }).onConflictDoNothing().returning()
    if (row) {
      await writeGuestProjects(tx, workspaceId, user.id, projectIds)
      await logActivity(tx, { workspaceId, actorId, entityType: 'member', entityId: user.id, action: 'added', data: { role: row.role } })
    }
    return row
  })
  if (!member) {
    throw createError({ status: 409, message: 'Already a member' })
  }
  return { userId: user.id, name: user.name, email: user.email, role: member.role, projectIds }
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
    if (role !== 'guest') {
      await writeGuestProjects(tx, workspaceId, userId, [])
    }
    if (role !== 'member' && role !== 'viewer') {
      await tx.delete(projectMembers).where(and(eq(projectMembers.workspaceId, workspaceId), eq(projectMembers.userId, userId)))
    }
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
    await writeGuestProjects(tx, workspaceId, userId, [])
    await tx.delete(projectMembers).where(and(eq(projectMembers.workspaceId, workspaceId), eq(projectMembers.userId, userId)))
    await logActivity(tx, { workspaceId, actorId, entityType: 'member', entityId: userId, action: 'removed' })
  })
}

export async function setGuestProjects(db: Db, actorId: string, workspaceId: string, userId: string, projectIds: string[]) {
  await requireRole(db, workspaceId, actorId, 'admin')
  const role = await getTargetRole(db, workspaceId, userId)
  if (role !== 'guest') {
    throw createError({ status: 400, message: 'Only guests are limited to projects' })
  }
  const unique = await assertGuestProjects(db, workspaceId, role, projectIds)
  await db.transaction(async (tx) => {
    await writeGuestProjects(tx, workspaceId, userId, unique)
    await logActivity(tx, { workspaceId, actorId, entityType: 'member', entityId: userId, action: 'projects_changed', data: { count: unique.length } })
  })
  return { userId, projectIds: unique }
}
