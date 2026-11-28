import { and, desc, eq, gt, isNull, lt, ne } from 'drizzle-orm'
import { createError } from 'nuxt/server'
import type { Db } from '../db'
import { sessions, users } from '../db/schema'

export type ClientInfo = { ip: string | null, userAgent: string | null }

const TOUCH_INTERVAL_MS = 5 * 60 * 1000

export async function createSession(db: Db, userId: string, client: ClientInfo, maxAgeDays: number) {
  const [session] = await db
    .insert(sessions)
    .values({ userId, ...client, expiresAt: new Date(Date.now() + maxAgeDays * 24 * 3600 * 1000) })
    .returning({ id: sessions.id })
  return session!.id
}

export async function resolveSession(db: Db, sessionId: string, userId: string) {
  const [row] = await db
    .select({ id: sessions.id, lastSeenAt: sessions.lastSeenAt, isAdmin: users.isAdmin, totpEnabledAt: users.totpEnabledAt })
    .from(sessions)
    .innerJoin(users, eq(users.id, sessions.userId))
    .where(and(eq(sessions.id, sessionId), eq(sessions.userId, userId), gt(sessions.expiresAt, new Date()), isNull(users.disabledAt)))
  if (!row) {
    return null
  }
  if (Date.now() - row.lastSeenAt.getTime() > TOUCH_INTERVAL_MS) {
    await db.update(sessions).set({ lastSeenAt: new Date() }).where(eq(sessions.id, sessionId))
  }
  return { isAdmin: row.isAdmin, twoFactorEnabled: !!row.totpEnabledAt }
}

const columns = { id: sessions.id, ip: sessions.ip, userAgent: sessions.userAgent, createdAt: sessions.createdAt, lastSeenAt: sessions.lastSeenAt }

export async function listSessions(db: Db, userId: string, currentId?: string) {
  const rows = await db
    .select(columns)
    .from(sessions)
    .where(and(eq(sessions.userId, userId), gt(sessions.expiresAt, new Date())))
    .orderBy(desc(sessions.lastSeenAt))
  return rows.map(row => ({ ...row, current: row.id === currentId }))
}

export async function revokeSession(db: Db, userId: string, sessionId: string) {
  const [row] = await db.delete(sessions).where(and(eq(sessions.id, sessionId), eq(sessions.userId, userId))).returning({ id: sessions.id })
  if (!row) {
    throw createError({ status: 404, message: 'Session not found' })
  }
}

export async function revokeSessions(db: Db, userId: string, options: { except?: string } = {}) {
  const deleted = await db
    .delete(sessions)
    .where(and(eq(sessions.userId, userId), options.except ? ne(sessions.id, options.except) : undefined))
    .returning({ id: sessions.id })
  return deleted.length
}

export async function purgeExpiredSessions(db: Db) {
  const deleted = await db.delete(sessions).where(lt(sessions.expiresAt, new Date())).returning({ id: sessions.id })
  return deleted.length
}
