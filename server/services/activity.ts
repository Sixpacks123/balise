import { randomUUID } from 'node:crypto'
import { aliasedTable, and, desc, eq, inArray, isNotNull, lt, not, notInArray, or, sql, type SQLWrapper } from 'drizzle-orm'
import type { Db, Tx } from '../db'
import { activityLog, agents, cycles, decisions, milestones, projects, releases, risks, tasks, users } from '../db/schema'
import { createError } from 'nuxt/server'
import { hasRole, memberProjectIds, requireRole, type Role } from './access'
import { getTask } from './tasks'

export type ActivityInput = {
  workspaceId: string
  actorId: string | null
  entityType: string
  entityId: string
  action: string
  data?: Record<string, unknown>
}

export function workspaceChannel(workspaceId: string) {
  return `workspace_${workspaceId.replaceAll('-', '')}`
}

export async function logActivity(tx: Db | Tx, input: ActivityInput) {
  const [entry] = await tx.insert(activityLog).values(input).returning()
  const event = {
    id: entry!.id,
    entityType: entry!.entityType,
    entityId: entry!.entityId,
    action: entry!.action,
    actorId: entry!.actorId,
    createdAt: entry!.createdAt
  }
  await publishEvent(tx, input.workspaceId, event)
  return entry!
}

/** Relays an event to the WebSocket clients of the workspace. */
export async function publishEvent(tx: Db | Tx, workspaceId: string, event: { id: string, entityType: string, entityId: string, action: string, actorId: string | null, createdAt: Date }) {
  await tx.execute(sql`select pg_notify(${workspaceChannel(workspaceId)}, ${JSON.stringify(event)})`)
}

/** Personal data (to-dos, favorites, notifications) stays out of the shared log: the event only tells the owner's tabs to refresh. */
export function publishPersonalEvent(tx: Db | Tx, workspaceId: string, entityType: string, userId: string, action: string, actorId: string | null = userId) {
  return publishEvent(tx, workspaceId, { id: randomUUID(), entityType, entityId: userId, action, actorId, createdAt: new Date() })
}

/** agents keeps only what coding agents did. */
export async function listActivity(db: Db, actorId: string, workspaceId: string, options: { before?: Date, limit: number, taskId?: string, agents?: boolean }) {
  const role: Role = await requireRole(db, workspaceId, actorId, 'viewer')
  if (options.taskId) {
    await getTask(db, actorId, workspaceId, options.taskId)
  } else if (role === 'guest') {
    throw createError({ status: 403, message: 'Guests cannot read the workspace activity' })
  }
  const actor = aliasedTable(users, 'actor')
  const subject = aliasedTable(users, 'subject')
  return db
    .select({
      id: activityLog.id,
      entityType: activityLog.entityType,
      entityId: activityLog.entityId,
      action: activityLog.action,
      data: activityLog.data,
      actorName: actor.name,
      actorIsAgent: isNotNull(agents.userId).mapWith(Boolean),
      memberName: subject.name,
      createdAt: activityLog.createdAt
    })
    .from(activityLog)
    .leftJoin(actor, eq(actor.id, activityLog.actorId))
    .leftJoin(agents, eq(agents.userId, activityLog.actorId))
    .leftJoin(subject, and(eq(activityLog.entityType, 'member'), eq(subject.id, activityLog.entityId)))
    .where(and(
      eq(activityLog.workspaceId, workspaceId),
      options.before ? lt(activityLog.createdAt, options.before) : undefined,
      options.taskId ? and(eq(activityLog.entityType, 'task'), eq(activityLog.entityId, options.taskId)) : undefined,
      options.agents ? isNotNull(agents.userId) : undefined,
      hasRole(role, 'admin') || options.taskId ? undefined : not(hiddenActivity(db, workspaceId, actorId))
    ))
    .orderBy(desc(activityLog.createdAt))
    .limit(options.limit)
}

/** Activity of private projects the user is not a member of. Entries of purged tasks are traced back to their project by the key of their ref, which never changes. */
function hiddenActivity(db: Db, workspaceId: string, userId: string) {
  const hiddenProjects = and(eq(projects.workspaceId, workspaceId), notInArray(projects.id, memberProjectIds(db, workspaceId, userId)))
  const hidden = db.select({ id: projects.id }).from(projects).where(hiddenProjects)
  const hiddenKeys = db.select({ key: projects.key }).from(projects).where(hiddenProjects)
  const hiddenTasks = db.select({ id: tasks.id }).from(tasks).where(and(eq(tasks.workspaceId, workspaceId), inArray(tasks.projectId, hidden)))
  const hiddenRef = inArray(sql`split_part(${activityLog.data}->>'ref', '-', 1)`, hiddenKeys)
  const entity = (type: string, ids: SQLWrapper) => and(eq(activityLog.entityType, type), inArray(activityLog.entityId, ids))
  return or(
    entity('project', hidden),
    entity('gitlab', hidden),
    and(eq(activityLog.entityType, 'task'), or(inArray(activityLog.entityId, hiddenTasks), hiddenRef)),
    and(eq(activityLog.entityType, 'comment'), or(inArray(sql`(${activityLog.data}->>'taskId')::uuid`, hiddenTasks), hiddenRef)),
    entity('milestone', db.select({ id: milestones.id }).from(milestones).where(inArray(milestones.projectId, hidden))),
    entity('cycle', db.select({ id: cycles.id }).from(cycles).where(inArray(cycles.projectId, hidden))),
    entity('release', db.select({ id: releases.id }).from(releases).where(inArray(releases.projectId, hidden))),
    entity('risk', db.select({ id: risks.id }).from(risks).where(inArray(risks.projectId, hidden))),
    entity('decision', db.select({ id: decisions.id }).from(decisions).where(inArray(decisions.projectId, hidden)))
  )!
}
