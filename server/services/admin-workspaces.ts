import { and, asc, count, eq, isNotNull, isNull, max, sql } from 'drizzle-orm'
import { createError } from 'nuxt/server'
import type { Db } from '../db'
import { activityLog, members, projects, tasks, users, workspaces } from '../db/schema'
import { logActivity } from './activity'
import { requireInstanceAdmin } from './admin'

export async function listAdminWorkspaces(db: Db, actorId: string) {
  await requireInstanceAdmin(db, actorId)
  const memberCounts = db.select({ workspaceId: members.workspaceId, value: count().as('member_count') }).from(members).groupBy(members.workspaceId).as('member_counts')
  const projectCounts = db.select({ workspaceId: projects.workspaceId, value: count().as('project_count') }).from(projects).groupBy(projects.workspaceId).as('project_counts')
  const taskCounts = db.select({ workspaceId: tasks.workspaceId, value: count().as('task_count') }).from(tasks).groupBy(tasks.workspaceId).as('task_counts')
  const lastActivity = db.select({ workspaceId: activityLog.workspaceId, value: max(activityLog.createdAt).as('last_activity_at') }).from(activityLog).groupBy(activityLog.workspaceId).as('last_activity')

  const [rows, owners, adminMemberships] = await Promise.all([
    db
      .select({
        id: workspaces.id,
        name: workspaces.name,
        slug: workspaces.slug,
        createdAt: workspaces.createdAt,
        members: sql<number>`coalesce(${memberCounts.value}, 0)`.mapWith(Number),
        projects: sql<number>`coalesce(${projectCounts.value}, 0)`.mapWith(Number),
        tasks: sql<number>`coalesce(${taskCounts.value}, 0)`.mapWith(Number),
        lastActivityAt: lastActivity.value
      })
      .from(workspaces)
      .leftJoin(memberCounts, eq(memberCounts.workspaceId, workspaces.id))
      .leftJoin(projectCounts, eq(projectCounts.workspaceId, workspaces.id))
      .leftJoin(taskCounts, eq(taskCounts.workspaceId, workspaces.id))
      .leftJoin(lastActivity, eq(lastActivity.workspaceId, workspaces.id))
      .orderBy(asc(workspaces.name)),
    db
      .select({ workspaceId: members.workspaceId, id: users.id, name: users.name, email: users.email })
      .from(members)
      .innerJoin(users, eq(users.id, members.userId))
      .where(and(eq(members.role, 'owner'), isNull(users.disabledAt)))
      .orderBy(asc(users.name)),
    db.select({ workspaceId: members.workspaceId, role: members.role }).from(members).where(eq(members.userId, actorId))
  ])

  return rows.map(row => ({
    ...row,
    owners: owners.filter(owner => owner.workspaceId === row.id).map(({ workspaceId: _, ...owner }) => owner),
    myRole: adminMemberships.find(membership => membership.workspaceId === row.id)?.role ?? null
  }))
}

async function requireWorkspace(db: Db, workspaceId: string) {
  const workspace = await db.query.workspaces.findFirst({ where: eq(workspaces.id, workspaceId) })
  if (!workspace) {
    throw createError({ status: 404, message: 'Workspace not found' })
  }
  return workspace
}

async function hasActiveOwner(db: Db, workspaceId: string) {
  const [row] = await db
    .select({ count: count() })
    .from(members)
    .innerJoin(users, eq(users.id, members.userId))
    .where(and(eq(members.workspaceId, workspaceId), eq(members.role, 'owner'), isNull(users.disabledAt)))
  return row!.count > 0
}

async function setMemberRole(db: Db, actorId: string, workspaceId: string, userId: string, role: 'owner' | 'admin') {
  await db.transaction(async (tx) => {
    const current = await tx.query.members.findFirst({ where: and(eq(members.workspaceId, workspaceId), eq(members.userId, userId)) })
    if (!current) {
      await tx.insert(members).values({ workspaceId, userId, role })
      await logActivity(tx, { workspaceId, actorId, entityType: 'member', entityId: userId, action: 'added', data: { role } })
    } else if (current.role !== role) {
      await tx.update(members).set({ role }).where(and(eq(members.workspaceId, workspaceId), eq(members.userId, userId)))
      await logActivity(tx, { workspaceId, actorId, entityType: 'member', entityId: userId, action: 'role_changed', data: { from: current.role, to: role } })
    }
  })
}

export async function assignWorkspaceOwner(db: Db, actorId: string, workspaceId: string, email: string) {
  await requireInstanceAdmin(db, actorId)
  const workspace = await requireWorkspace(db, workspaceId)
  if (await hasActiveOwner(db, workspaceId)) {
    throw createError({ status: 409, message: 'This workspace has an owner: ask them to transfer ownership' })
  }
  const user = await db.query.users.findFirst({ columns: { id: true, name: true, email: true }, where: and(eq(users.email, email), isNull(users.disabledAt), isNotNull(users.emailVerifiedAt)) })
  if (!user) {
    throw createError({ status: 404, message: 'No active user with this verified email' })
  }
  await setMemberRole(db, actorId, workspaceId, user.id, 'owner')
  return { workspace: { id: workspace.id, name: workspace.name }, owner: user }
}

export async function joinWorkspaceAsAdmin(db: Db, actorId: string, workspaceId: string) {
  await requireInstanceAdmin(db, actorId)
  const workspace = await requireWorkspace(db, workspaceId)
  const current = await db.query.members.findFirst({ where: and(eq(members.workspaceId, workspaceId), eq(members.userId, actorId)) })
  if (current) {
    throw createError({ status: 409, message: 'Already a member' })
  }
  await setMemberRole(db, actorId, workspaceId, actorId, 'admin')
  return { id: workspace.id, name: workspace.name, slug: workspace.slug }
}

export async function deleteWorkspaceAsAdmin(db: Db, actorId: string, workspaceId: string) {
  await requireInstanceAdmin(db, actorId)
  const workspace = await requireWorkspace(db, workspaceId)
  await db.transaction(async (tx) => {
    await logActivity(tx, { workspaceId, actorId, entityType: 'workspace', entityId: workspaceId, action: 'deleted' })
    await tx.delete(workspaces).where(eq(workspaces.id, workspaceId))
  })
  return { id: workspace.id, name: workspace.name }
}
