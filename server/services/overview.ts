import { and, asc, count, eq, gte, inArray, isNull, lt, notExists, notInArray, sql } from 'drizzle-orm'
import type { Db } from '../db'
import { activityLog, approvalReviewers, approvals, guestProjects, members, projectMembers, projects, tasks, users, workspaces } from '../db/schema'

const finished: ('done' | 'canceled')[] = ['done', 'canceled']

/** Personal overview across every workspace the user belongs to. */
export async function getOverview(db: Db, userId: string, now = new Date()) {
  const myWorkspaces = db.select({ id: members.workspaceId }).from(members).where(eq(members.userId, userId))
  const hiddenFromGuest = db
    .select({ one: sql`1` })
    .from(members)
    .where(and(
      eq(members.workspaceId, tasks.workspaceId),
      eq(members.userId, userId),
      eq(members.role, 'guest'),
      notInArray(tasks.projectId, db.select({ id: guestProjects.projectId }).from(guestProjects).where(and(eq(guestProjects.workspaceId, tasks.workspaceId), eq(guestProjects.userId, userId))))
    ))
  const hiddenPrivate = db
    .select({ one: sql`1` })
    .from(members)
    .where(and(
      eq(members.workspaceId, tasks.workspaceId),
      eq(members.userId, userId),
      inArray(members.role, ['member', 'viewer']),
      eq(projects.isPrivate, true),
      notExists(db.select({ one: sql`1` }).from(projectMembers).where(and(eq(projectMembers.projectId, tasks.projectId), eq(projectMembers.userId, userId))))
    ))
  const mine = and(inArray(tasks.workspaceId, myWorkspaces), eq(tasks.assigneeId, userId), isNull(tasks.deletedAt), isNull(projects.archivedAt), notExists(hiddenFromGuest), notExists(hiddenPrivate))

  const openTasks = await db
    .select({
      id: tasks.id,
      workspaceId: tasks.workspaceId,
      workspaceName: workspaces.name,
      projectKey: projects.key,
      number: tasks.number,
      title: tasks.title,
      status: tasks.status,
      priority: tasks.priority,
      dueDate: tasks.dueDate
    })
    .from(tasks)
    .innerJoin(projects, eq(projects.id, tasks.projectId))
    .innerJoin(workspaces, eq(workspaces.id, tasks.workspaceId))
    .where(and(mine, notInArray(tasks.status, finished)))
    .orderBy(sql`${tasks.dueDate} asc nulls last`, asc(tasks.number))
    .limit(100)

  const toApprove = await db
    .select({
      id: approvals.id,
      workspaceId: tasks.workspaceId,
      workspaceName: workspaces.name,
      projectKey: projects.key,
      number: tasks.number,
      title: tasks.title,
      requesterName: users.name,
      createdAt: approvals.createdAt
    })
    .from(approvalReviewers)
    .innerJoin(approvals, eq(approvals.id, approvalReviewers.approvalId))
    .innerJoin(tasks, and(eq(tasks.id, approvals.taskId), isNull(tasks.deletedAt)))
    .innerJoin(projects, eq(projects.id, tasks.projectId))
    .innerJoin(workspaces, eq(workspaces.id, tasks.workspaceId))
    .leftJoin(users, eq(users.id, approvals.requestedById))
    .where(and(
      eq(approvalReviewers.userId, userId),
      isNull(approvalReviewers.decision),
      eq(approvals.status, 'pending'),
      inArray(tasks.workspaceId, myWorkspaces),
      isNull(projects.archivedAt),
      notExists(hiddenFromGuest),
      notExists(hiddenPrivate)
    ))
    .orderBy(asc(approvals.createdAt))
    .limit(50)

  const byStatus = await db
    .select({ status: tasks.status, count: count() })
    .from(tasks)
    .innerJoin(projects, eq(projects.id, tasks.projectId))
    .where(mine)
    .groupBy(tasks.status)

  const byProject = await db
    .select({
      workspaceId: projects.workspaceId,
      workspaceName: workspaces.name,
      key: projects.key,
      name: projects.name,
      open: sql<number>`count(*) filter (where ${tasks.status} not in ('done', 'canceled'))`.mapWith(Number),
      done: sql<number>`count(*) filter (where ${tasks.status} = 'done')`.mapWith(Number)
    })
    .from(tasks)
    .innerJoin(projects, eq(projects.id, tasks.projectId))
    .innerJoin(workspaces, eq(workspaces.id, tasks.workspaceId))
    .where(mine)
    .groupBy(projects.workspaceId, workspaces.name, projects.key, projects.name)
    .orderBy(asc(workspaces.name), asc(projects.key))

  const weeks = 8
  const start = startOfWeek(new Date(now.getTime() - (weeks - 1) * 7 * 86400000))
  const completed = await db
    .select({ week: sql<string>`to_char(date_trunc('week', ${activityLog.createdAt} at time zone 'UTC'), 'YYYY-MM-DD')`, count: count() })
    .from(activityLog)
    .where(and(
      inArray(activityLog.workspaceId, myWorkspaces),
      eq(activityLog.actorId, userId),
      eq(activityLog.entityType, 'task'),
      eq(activityLog.action, 'updated'),
      sql`${activityLog.data}->>'status' = 'done'`,
      gte(activityLog.createdAt, start)
    ))
    .groupBy(sql`1`)
  const completedPerWeek = Array.from({ length: weeks }, (_, i) => {
    const week = new Date(start.getTime() + i * 7 * 86400000).toISOString().slice(0, 10)
    return { week, count: completed.find(row => row.week === week)?.count ?? 0 }
  })

  const today = now.toISOString().slice(0, 10)
  const thisWeek = startOfWeek(now)
  const dueWeeks = 6
  const horizon = new Date(thisWeek.getTime() + dueWeeks * 7 * 86400000).toISOString().slice(0, 10)
  const due = await db
    .select({ dueDate: sql<string>`${tasks.dueDate}::text`, count: count() })
    .from(tasks)
    .innerJoin(projects, eq(projects.id, tasks.projectId))
    .where(and(mine, notInArray(tasks.status, finished), lt(tasks.dueDate, horizon)))
    .groupBy(tasks.dueDate)
  /** Open tasks by due week: overdue first (`week: null`), then this week and the next ones. */
  const workload: { week: string | null, count: number }[] = [
    { week: null, count: due.filter(row => row.dueDate < today).reduce((sum, row) => sum + row.count, 0) },
    ...Array.from({ length: dueWeeks }, (_, i) => {
      const from = new Date(thisWeek.getTime() + i * 7 * 86400000).toISOString().slice(0, 10)
      const to = new Date(thisWeek.getTime() + (i + 1) * 7 * 86400000).toISOString().slice(0, 10)
      return { week: from, count: due.filter(row => row.dueDate >= today && row.dueDate >= from && row.dueDate < to).reduce((sum, row) => sum + row.count, 0) }
    })
  ]

  return {
    openTasks: openTasks.map(({ projectKey, number, ...task }) => ({ ...task, projectKey, ref: `${projectKey}-${number}` })),
    /** Approval requests waiting for the user's decision */
    approvals: toApprove.map(({ projectKey, number, ...approval }) => ({ ...approval, ref: `${projectKey}-${number}` })),
    byStatus,
    byProject,
    completedPerWeek,
    workload
  }
}

function startOfWeek(date: Date) {
  const day = (date.getUTCDay() + 6) % 7
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() - day))
}
