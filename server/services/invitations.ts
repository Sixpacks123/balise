import { and, asc, eq, gt, inArray, isNotNull, sql } from 'drizzle-orm'
import { createError } from 'nuxt/server'
import type { Db } from '../db'
import { invitations, members, projects, users, workspaces } from '../db/schema'
import { requireRole, type Role } from './access'
import { logActivity } from './activity'
import { addMember, assertGuestProjects, writeGuestProjects } from './members'
import { generateToken, hashToken } from './secrets'

const VALIDITY_MS = 7 * 24 * 3600 * 1000

type Invitation = typeof invitations.$inferSelect

export async function inviteMember(db: Db, actorId: string, workspaceId: string, input: { email: string, role: Role, projectIds?: string[] }) {
  const actorRole = await requireRole(db, workspaceId, actorId, 'admin')
  if (input.role === 'owner' && actorRole !== 'owner') {
    throw createError({ status: 403, message: 'Only an owner can add an owner' })
  }
  const projectIds = await assertGuestProjects(db, workspaceId, input.role, input.projectIds ?? [])
  const verified = await db.query.users.findFirst({ columns: { id: true }, where: and(eq(users.email, input.email), isNotNull(users.emailVerifiedAt)) })
  if (verified) {
    return { invited: false as const, member: await addMember(db, actorId, workspaceId, input) }
  }
  const token = generateToken()
  const invitation = await db.transaction(async (tx) => {
    const values = { workspaceId, email: input.email, role: input.role, projectIds, tokenHash: hashToken(token), invitedBy: actorId, expiresAt: new Date(Date.now() + VALIDITY_MS) }
    const [row] = await tx
      .insert(invitations)
      .values(values)
      .onConflictDoUpdate({ target: [invitations.workspaceId, invitations.email], set: { ...values, createdAt: new Date() } })
      .returning({ id: invitations.id, email: invitations.email, role: invitations.role, projectIds: invitations.projectIds, expiresAt: invitations.expiresAt })
    await logActivity(tx, { workspaceId, actorId, entityType: 'invitation', entityId: row!.id, action: 'created', data: { email: row!.email, role: row!.role } })
    return row!
  })
  return { invited: true as const, invitation, token }
}

export async function listInvitations(db: Db, actorId: string, workspaceId: string) {
  await requireRole(db, workspaceId, actorId, 'admin')
  return db
    .select({ id: invitations.id, email: invitations.email, role: invitations.role, projectIds: invitations.projectIds, expiresAt: invitations.expiresAt, invitedByName: users.name })
    .from(invitations)
    .leftJoin(users, eq(users.id, invitations.invitedBy))
    .where(eq(invitations.workspaceId, workspaceId))
    .orderBy(asc(invitations.email))
}

export async function cancelInvitation(db: Db, actorId: string, workspaceId: string, invitationId: string) {
  await requireRole(db, workspaceId, actorId, 'admin')
  await db.transaction(async (tx) => {
    const [row] = await tx
      .delete(invitations)
      .where(and(eq(invitations.id, invitationId), eq(invitations.workspaceId, workspaceId)))
      .returning({ id: invitations.id, email: invitations.email })
    if (!row) {
      throw createError({ status: 404, message: 'Invitation not found' })
    }
    await logActivity(tx, { workspaceId, actorId, entityType: 'invitation', entityId: row.id, action: 'canceled', data: { email: row.email } })
  })
}

export async function findInvitation(db: Db, token: string) {
  const invitation = await db.query.invitations.findFirst({
    where: and(eq(invitations.tokenHash, hashToken(token)), gt(invitations.expiresAt, new Date()))
  })
  if (!invitation) {
    throw createError({ status: 404, message: 'Invitation not found or expired' })
  }
  return invitation
}

export async function describeInvitation(db: Db, token: string) {
  const invitation = await findInvitation(db, token)
  const workspace = await db.query.workspaces.findFirst({ columns: { name: true }, where: eq(workspaces.id, invitation.workspaceId) })
  const account = await db.query.users.findFirst({ columns: { id: true }, where: eq(users.email, invitation.email) })
  return { workspaceName: workspace!.name, email: invitation.email, role: invitation.role, hasAccount: !!account, expiresAt: invitation.expiresAt }
}

export async function joinFromInvitation(db: Db, userId: string, invitation: Invitation) {
  await db.transaction(async (tx) => {
    const [removed] = await tx.delete(invitations).where(and(eq(invitations.workspaceId, invitation.workspaceId), eq(invitations.id, invitation.id))).returning({ id: invitations.id })
    if (!removed) {
      throw createError({ status: 404, message: 'Invitation not found or expired' })
    }
    const [member] = await tx.insert(members).values({ workspaceId: invitation.workspaceId, userId, role: invitation.role }).onConflictDoNothing().returning()
    if (member) {
      const granted = invitation.role === 'guest' && invitation.projectIds.length
        ? await tx.select({ id: projects.id }).from(projects).where(and(eq(projects.workspaceId, invitation.workspaceId), inArray(projects.id, invitation.projectIds)))
        : []
      await writeGuestProjects(tx, invitation.workspaceId, userId, granted.map(project => project.id))
      await logActivity(tx, { workspaceId: invitation.workspaceId, actorId: userId, entityType: 'member', entityId: userId, action: 'joined', data: { role: member.role } })
    }
  })
  return { workspaceId: invitation.workspaceId }
}

export async function acceptInvitation(db: Db, userId: string, token: string) {
  const invitation = await findInvitation(db, token)
  const user = await db.query.users.findFirst({ columns: { email: true }, where: eq(users.id, userId) })
  if (user?.email !== invitation.email) {
    throw createError({ status: 403, message: 'This invitation is for another email' })
  }
  // The link was sent to this address: opening it verifies the email.
  await db.update(users).set({ emailVerifiedAt: sql`coalesce(${users.emailVerifiedAt}, now())` }).where(eq(users.id, userId))
  return joinFromInvitation(db, userId, invitation)
}
