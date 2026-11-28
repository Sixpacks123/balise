import { and, eq } from 'drizzle-orm'
import { createError } from 'nuxt/server'
import type { Db } from '../db'
import { members } from '../db/schema'

export type Role = typeof members.$inferSelect.role

const rank: Record<Role, number> = { viewer: 0, member: 1, admin: 2, owner: 3 }

export function hasRole(role: Role, minimum: Role) {
  return rank[role] >= rank[minimum]
}

export async function getMemberRole(db: Db, workspaceId: string, userId: string) {
  const member = await db.query.members.findFirst({
    columns: { role: true },
    where: and(eq(members.workspaceId, workspaceId), eq(members.userId, userId))
  })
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
