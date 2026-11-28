import { and, eq, gt, lt, sql } from 'drizzle-orm'
import { createError } from 'nuxt/server'
import type { Db } from '../db'
import { rateLimits } from '../db/schema'

export async function hitRateLimit(db: Db, key: string, windowMs: number) {
  const resetAt = new Date(Date.now() + windowMs)
  const [row] = await db
    .insert(rateLimits)
    .values({ key, count: 1, resetAt })
    .onConflictDoUpdate({
      target: rateLimits.key,
      set: {
        count: sql`case when ${rateLimits.resetAt} < now() then 1 else ${rateLimits.count} + 1 end`,
        resetAt: sql`case when ${rateLimits.resetAt} < now() then ${resetAt.toISOString()}::timestamptz else ${rateLimits.resetAt} end`
      }
    })
    .returning({ count: rateLimits.count, resetAt: rateLimits.resetAt })
  return row!
}

export async function currentCount(db: Db, key: string) {
  const row = await db.query.rateLimits.findFirst({ where: and(eq(rateLimits.key, key), gt(rateLimits.resetAt, new Date())) })
  return row ?? null
}

export async function clearRateLimit(db: Db, key: string) {
  await db.delete(rateLimits).where(eq(rateLimits.key, key))
}

export async function enforceRateLimit(db: Db, key: string, limit: number, windowMs: number) {
  const { count, resetAt } = await hitRateLimit(db, key, windowMs)
  if (count > limit) {
    throw tooManyRequests(resetAt)
  }
}

export function tooManyRequests(resetAt: Date, message = 'Too many attempts') {
  const minutes = Math.max(1, Math.ceil((resetAt.getTime() - Date.now()) / 60000))
  return createError({ status: 429, message: `${message}, try again in ${minutes} minute${minutes > 1 ? 's' : ''}` })
}

export async function purgeRateLimits(db: Db) {
  const deleted = await db.delete(rateLimits).where(lt(rateLimits.resetAt, new Date())).returning({ key: rateLimits.key })
  return deleted.length
}

export function lockKey(email: string) {
  return `login-failed:${email}`
}

const LOCK_WINDOW_MS = 15 * 60 * 1000

export async function assertNotLocked(db: Db, email: string, maxAttempts: number) {
  const row = await currentCount(db, lockKey(email))
  if (row && row.count >= maxAttempts) {
    throw tooManyRequests(row.resetAt, 'Too many failed sign-ins')
  }
}

export async function recordFailedLogin(db: Db, email: string) {
  return hitRateLimit(db, lockKey(email), LOCK_WINDOW_MS)
}

export async function isLocked(db: Db, email: string, maxAttempts: number) {
  const row = await currentCount(db, lockKey(email))
  return !!row && row.count >= maxAttempts
}
