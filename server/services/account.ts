import { and, asc, count, eq, inArray, or } from 'drizzle-orm'
import { createError } from 'nuxt/server'
import type { Db } from '../db'
import { comments, members, projects, tasks, todos, userIdentities, users, workspaces } from '../db/schema'
import { ensureInstanceAdmin } from './users'

export async function deleteAccount(db: Db, userId: string) {
  await db.transaction(async (tx) => {
    const owned = await tx
      .select({ workspaceId: members.workspaceId, name: workspaces.name })
      .from(members)
      .innerJoin(workspaces, eq(workspaces.id, members.workspaceId))
      .where(and(eq(members.userId, userId), eq(members.role, 'owner')))
    for (const workspace of owned) {
      const [owners] = await tx.select({ count: count() }).from(members).where(and(eq(members.workspaceId, workspace.workspaceId), eq(members.role, 'owner')))
      if (owners!.count <= 1) {
        throw createError({ status: 409, message: `Sole owner of workspace ${workspace.name}: transfer ownership first` })
      }
    }
    const [deleted] = await tx.delete(users).where(eq(users.id, userId)).returning({ id: users.id })
    if (!deleted) {
      throw createError({ status: 404, message: 'User not found' })
    }
  })
}

export async function deleteOwnAccount(db: Db, userId: string, confirmEmail: string) {
  const user = await db.query.users.findFirst({ columns: { email: true }, where: eq(users.id, userId) })
  if (!user) {
    throw createError({ status: 404, message: 'User not found' })
  }
  if (user.email.toLowerCase() !== confirmEmail.trim().toLowerCase()) {
    throw createError({ status: 400, message: 'Type your email to confirm' })
  }
  await deleteAccount(db, userId)
  await ensureInstanceAdmin(db)
}

export async function exportAccountData(db: Db, userId: string) {
  const user = await db.query.users.findFirst({ where: eq(users.id, userId) })
  if (!user) {
    throw createError({ status: 404, message: 'User not found' })
  }
  const memberships = await db
    .select({ id: workspaces.id, name: workspaces.name, role: members.role, joinedAt: members.createdAt })
    .from(members)
    .innerJoin(workspaces, eq(workspaces.id, members.workspaceId))
    .where(eq(members.userId, userId))
    .orderBy(asc(workspaces.name))
  const workspaceIds = memberships.map(workspace => workspace.id)
  const [identities, taskRows, commentRows, todoRows] = await Promise.all([
    db
      .select({ provider: userIdentities.provider, email: userIdentities.email, createdAt: userIdentities.createdAt })
      .from(userIdentities)
      .where(eq(userIdentities.userId, userId)),
    workspaceIds.length
      ? db
          .select({
            workspaceId: tasks.workspaceId,
            ref: projects.key,
            number: tasks.number,
            title: tasks.title,
            description: tasks.description,
            status: tasks.status,
            priority: tasks.priority,
            dueDate: tasks.dueDate,
            assigneeId: tasks.assigneeId,
            createdById: tasks.createdById,
            createdAt: tasks.createdAt,
            updatedAt: tasks.updatedAt
          })
          .from(tasks)
          .innerJoin(projects, eq(projects.id, tasks.projectId))
          .where(and(inArray(tasks.workspaceId, workspaceIds), or(eq(tasks.assigneeId, userId), eq(tasks.createdById, userId))))
          .orderBy(asc(projects.key), asc(tasks.number))
      : [],
    workspaceIds.length
      ? db
          .select({ workspaceId: comments.workspaceId, key: projects.key, number: tasks.number, body: comments.body, createdAt: comments.createdAt, updatedAt: comments.updatedAt })
          .from(comments)
          .innerJoin(tasks, eq(tasks.id, comments.taskId))
          .innerJoin(projects, eq(projects.id, tasks.projectId))
          .where(and(inArray(comments.workspaceId, workspaceIds), eq(comments.authorId, userId)))
          .orderBy(asc(comments.createdAt))
      : [],
    workspaceIds.length
      ? db
          .select({ workspaceId: todos.workspaceId, title: todos.title, notes: todos.notes, dueDate: todos.dueDate, doneAt: todos.doneAt, createdAt: todos.createdAt })
          .from(todos)
          .where(and(inArray(todos.workspaceId, workspaceIds), eq(todos.userId, userId)))
          .orderBy(asc(todos.createdAt))
      : []
  ])
  return {
    exportedAt: new Date().toISOString(),
    profile: { name: user.name, email: user.email, isAdmin: user.isAdmin, twoFactorEnabled: !!user.totpEnabledAt, createdAt: user.createdAt, lastLoginAt: user.lastLoginAt },
    identities,
    workspaces: memberships,
    tasks: taskRows.map(({ ref, number, assigneeId, createdById, ...task }) => ({
      ...task,
      ref: `${ref}-${number}`,
      assignedToMe: assigneeId === userId,
      createdByMe: createdById === userId
    })),
    comments: commentRows.map(({ key, number, ...comment }) => ({ ...comment, task: `${key}-${number}` })),
    todos: todoRows
  }
}
