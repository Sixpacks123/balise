import { and, eq, inArray, isNull, not, notExists, or, type SQL } from 'drizzle-orm'
import type { AnyPgColumn } from 'drizzle-orm/pg-core'
import { createError } from 'nuxt/server'
import type { Db } from '../db'
import { agents, guestProjects, members, projectMembers, projects, users } from '../db/schema'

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

/** An agent limited to some projects: every project is private to it, and it is a member of the allowed ones. */
function restrictedAgent(db: Db, userId: string) {
  return db.select({ id: agents.userId }).from(agents).where(and(eq(agents.userId, userId), eq(agents.allProjects, false)))
}

/** Public projects, and the private ones the user is a member of. */
export function memberProjectIds(db: Db, workspaceId: string, userId: string) {
  const mine = db.select({ id: projectMembers.projectId }).from(projectMembers).where(and(eq(projectMembers.workspaceId, workspaceId), eq(projectMembers.userId, userId)))
  const shared = and(not(projects.isPrivate), notExists(restrictedAgent(db, userId)))
  return db.select({ id: projects.id }).from(projects).where(and(eq(projects.workspaceId, workspaceId), or(shared, inArray(projects.id, mine))))
}

/** Condition on a project id column limiting a user to the projects they can see. */
export type ProjectScope = (column: AnyPgColumn) => SQL | undefined

export function projectScope(db: Db, workspaceId: string, userId: string, role: Role): ProjectScope {
  if (role === 'guest') {
    return column => inArray(column, guestProjectIds(db, workspaceId, userId))
  }
  if (hasRole(role, 'admin')) {
    return () => undefined
  }
  return column => inArray(column, memberProjectIds(db, workspaceId, userId))
}

/**
 * Role of a user on a project: the project role replaces the workspace role of members and viewers.
 * Workspace admins and owners keep theirs. Null when the project is not visible to the user.
 */
export async function getProjectRole(db: Db, workspaceId: string, projectId: string, userId: string): Promise<Role | null> {
  const role = await getMemberRole(db, workspaceId, userId)
  if (!role) {
    return null
  }
  const [project] = await db
    .select({ isPrivate: projects.isPrivate, projectRole: projectMembers.role, guest: guestProjects.projectId, restricted: agents.userId })
    .from(projects)
    .leftJoin(projectMembers, and(eq(projectMembers.projectId, projects.id), eq(projectMembers.userId, userId)))
    .leftJoin(guestProjects, and(eq(guestProjects.projectId, projects.id), eq(guestProjects.userId, userId)))
    .leftJoin(agents, and(eq(agents.userId, userId), eq(agents.allProjects, false)))
    .where(and(eq(projects.workspaceId, workspaceId), eq(projects.id, projectId)))
  return project ? roleOnProject(role, project) : null
}

type ProjectAccess = { isPrivate: boolean, projectRole: Role | null, guest: string | null, restricted: string | null }

function roleOnProject(role: Role, project: ProjectAccess): Role | null {
  if (role === 'guest') {
    return project.guest ? 'guest' : null
  }
  if (hasRole(role, 'admin')) {
    return role
  }
  if ((project.isPrivate || project.restricted) && !project.projectRole) {
    return null
  }
  return project.projectRole ?? role
}

/** Active members of the workspace who can see a project, in one query. */
export async function projectReaders(db: Db, workspaceId: string, projectId: string) {
  const rows = await db
    .select({ userId: users.id, email: users.email, name: users.name, role: members.role, isPrivate: projects.isPrivate, projectRole: projectMembers.role, guest: guestProjects.projectId, restricted: agents.userId })
    .from(members)
    .innerJoin(users, and(eq(users.id, members.userId), isNull(users.disabledAt)))
    .innerJoin(projects, and(eq(projects.workspaceId, members.workspaceId), eq(projects.id, projectId)))
    .leftJoin(projectMembers, and(eq(projectMembers.projectId, projects.id), eq(projectMembers.userId, members.userId)))
    .leftJoin(guestProjects, and(eq(guestProjects.projectId, projects.id), eq(guestProjects.userId, members.userId)))
    .leftJoin(agents, and(eq(agents.userId, members.userId), eq(agents.allProjects, false)))
    .where(eq(members.workspaceId, workspaceId))
  return rows.filter(row => roleOnProject(row.role, row)).map(({ userId, email, name }) => ({ userId, email, name }))
}

/** requireRole on a project: 404 when the project is not visible, 403 when the project role is too low. */
export async function requireProjectRole(db: Db, workspaceId: string, projectId: string, userId: string, minimum: Role) {
  const role = await getProjectRole(db, workspaceId, projectId, userId)
  if (!role) {
    throw createError({ status: 404, message: 'Project not found' })
  }
  if (!hasRole(role, minimum)) {
    throw createError({ status: 403, message: `Requires role ${minimum} on this project` })
  }
  return role
}

/** requireRole for reads: also returns the scope of projects the user can see. */
export async function requireReader(db: Db, workspaceId: string, userId: string, minimum: Role = 'viewer') {
  const role = await requireRole(db, workspaceId, userId, minimum)
  return { role, visible: projectScope(db, workspaceId, userId, role) }
}
