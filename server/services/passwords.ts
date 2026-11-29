import { and, eq, gt, isNull, sql } from 'drizzle-orm'
import { createError } from 'nuxt/server'
import type { Db } from '../db'
import { passwordResets, sessions, users } from '../db/schema'
import { generateToken, hashToken } from './secrets'

const VALIDITY_MS = 3600 * 1000

export async function createPasswordReset(db: Db, email: string) {
  const user = await db.query.users.findFirst({ columns: { id: true }, where: and(eq(users.email, email), isNull(users.disabledAt)) })
  return user ? createPasswordResetForUser(db, user.id) : null
}

export async function createPasswordResetForUser(db: Db, userId: string, validityMs = VALIDITY_MS) {
  const token = generateToken()
  await db.transaction(async (tx) => {
    await tx.delete(passwordResets).where(eq(passwordResets.userId, userId))
    await tx.insert(passwordResets).values({ userId, tokenHash: hashToken(token), expiresAt: new Date(Date.now() + validityMs) })
  })
  return token
}

export async function resetPassword(db: Db, token: string, passwordHash: string) {
  return db.transaction(async (tx) => {
    const [reset] = await tx
      .update(passwordResets)
      .set({ usedAt: new Date() })
      .where(and(eq(passwordResets.tokenHash, hashToken(token)), isNull(passwordResets.usedAt), gt(passwordResets.expiresAt, new Date())))
      .returning({ userId: passwordResets.userId })
    if (!reset) {
      throw createError({ status: 400, message: 'Invalid or expired reset link' })
    }
    const [user] = await tx.update(users).set({ passwordHash, emailVerifiedAt: sql`coalesce(${users.emailVerifiedAt}, now())` }).where(and(eq(users.id, reset.userId), isNull(users.disabledAt))).returning()
    if (!user) {
      throw createError({ status: 400, message: 'Invalid or expired reset link' })
    }
    await tx.delete(sessions).where(eq(sessions.userId, user.id))
    return user
  })
}
