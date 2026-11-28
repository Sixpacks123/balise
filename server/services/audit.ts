import { and, desc, eq, lt } from 'drizzle-orm'
import type { Db } from '../db'
import { auditLog, users } from '../db/schema'
import { requireInstanceAdmin } from './admin'
import type { AuditAction } from '#shared/schemas/admin'
import type { ClientInfo } from './sessions'

export type AuditInput = {
  actorId: string | null
  action: AuditAction
  targetType?: string
  targetId?: string
  data?: Record<string, unknown>
}

export async function recordAudit(db: Db, input: AuditInput, client: ClientInfo) {
  await db.insert(auditLog).values({ ...input, ...client })
}

export async function listAudit(db: Db, actorId: string, query: { actorId?: string, action?: string, before?: Date, limit: number }) {
  await requireInstanceAdmin(db, actorId)
  return db
    .select({
      id: auditLog.id,
      action: auditLog.action,
      actorId: auditLog.actorId,
      actorName: users.name,
      targetType: auditLog.targetType,
      targetId: auditLog.targetId,
      data: auditLog.data,
      ip: auditLog.ip,
      userAgent: auditLog.userAgent,
      createdAt: auditLog.createdAt
    })
    .from(auditLog)
    .leftJoin(users, eq(users.id, auditLog.actorId))
    .where(and(
      query.actorId ? eq(auditLog.actorId, query.actorId) : undefined,
      query.action ? eq(auditLog.action, query.action) : undefined,
      query.before ? lt(auditLog.createdAt, query.before) : undefined
    ))
    .orderBy(desc(auditLog.createdAt))
    .limit(query.limit)
}

export async function purgeAudit(db: Db, retentionDays: number) {
  const deleted = await db
    .delete(auditLog)
    .where(lt(auditLog.createdAt, new Date(Date.now() - retentionDays * 24 * 3600 * 1000)))
    .returning({ id: auditLog.id })
  return deleted.length
}
