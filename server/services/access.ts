import { and, eq, inArray, isNull, type SQL } from 'drizzle-orm'
import type { AnyPgColumn } from 'drizzle-orm/pg-core'
import { createError } from 'nuxt/server'
import type { Db } from '../db'
import { guestProjects, members, users } from '../db/schema'

export type Role = typeof members.$inferSelect.role

const rank: Record<Role, number> = { viewer: 0, guest: 1, member: 2, admin: 3, owner: 4 }

export function hasRole(role: Role, minimum: Role) {
  return rank[role] >= rank[minimum]
}

export async function getMemberRole(db: Db, workspaceId: string, userId: string) {
  const [member] = await db
    .select({ role: members.role })
    .from(members)
    .innerJoin(users, eq(users.id, members.userId))
    .where(and(eq(members.workspaceId, workspaceId), eq(members.userId, userId), isNull(users.disabledAt)))
  return member?.role ?? null
}

export async function requireRole(db: Db, workspaceId: string, userId: string, minimum: Role) {
  const role = await getMemberRole(db, workspaceId, userId)
  if (!role) {
    throw createError({ status: 404, message: 'Workspace not found' })
  }
  if (!hasRole(role, minimum)) {
    throw createError({ status: 403, message: `Requires role ${minimum}` })
  }
  return role
}

export function guestProjectIds(db: Db, workspaceId: string, userId: string) {
  return db.select({ id: guestProjects.projectId }).from(guestProjects).where(and(eq(guestProjects.workspaceId, workspaceId), eq(guestProjects.userId, userId)))
}

/** Condition on a project id column limiting a guest to the projects they were given. */
export type ProjectScope = (column: AnyPgColumn) => SQL | undefined

export function projectScope(db: Db, workspaceId: string, userId: string, role: Role): ProjectScope {
  return column => role === 'guest' ? inArray(column, guestProjectIds(db, workspaceId, userId)) : undefined
}

/** requireRole for reads: also returns the scope of projects the user can see. */
export async function requireReader(db: Db, workspaceId: string, userId: string, minimum: Role = 'viewer') {
  const role = await requireRole(db, workspaceId, userId, minimum)
  return { role, visible: projectScope(db, workspaceId, userId, role) }
}
