import { aliasedTable, and, desc, eq, lt, sql } from 'drizzle-orm'
import type { Db } from '../db'
import { activityLog, users } from '../db/schema'
import { createError } from 'nuxt/server'
import { requireRole } from './access'
import { getTask } from './tasks'

type Tx = Parameters<Parameters<Db['transaction']>[0]>[0]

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

// For personal data (reminders, notifications) that has no place in the shared activity log.
export async function publishEvent(tx: Db | Tx, workspaceId: string, event: { id: string, entityType: string, entityId: string, action: string, actorId: string | null, createdAt: Date }) {
  await tx.execute(sql`select pg_notify(${workspaceChannel(workspaceId)}, ${JSON.stringify(event)})`)
}

export async function listActivity(db: Db, actorId: string, workspaceId: string, options: { before?: Date, limit: number, taskId?: string }) {
  if (options.taskId) {
    await getTask(db, actorId, workspaceId, options.taskId)
  } else if (await requireRole(db, workspaceId, actorId, 'viewer') === 'guest') {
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
      memberName: subject.name,
      createdAt: activityLog.createdAt
    })
    .from(activityLog)
    .leftJoin(actor, eq(actor.id, activityLog.actorId))
    .leftJoin(subject, and(eq(activityLog.entityType, 'member'), eq(subject.id, activityLog.entityId)))
    .where(and(
      eq(activityLog.workspaceId, workspaceId),
      options.before ? lt(activityLog.createdAt, options.before) : undefined,
      options.taskId ? and(eq(activityLog.entityType, 'task'), eq(activityLog.entityId, options.taskId)) : undefined
    ))
    .orderBy(desc(activityLog.createdAt))
    .limit(options.limit)
}
