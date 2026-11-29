import { and, eq, gt, isNull } from 'drizzle-orm'
import { createError } from 'nuxt/server'
import type { Db } from '../db'
import { emailVerifications, users } from '../db/schema'
import { generateToken, hashToken } from './secrets'

const VALIDITY_MS = 24 * 3600 * 1000

/** A new link for the account's current email, replacing the previous one. Null when there is nothing to verify. */
export async function createEmailVerification(db: Db, userId: string) {
  const user = await db.query.users.findFirst({
    columns: { email: true },
    where: and(eq(users.id, userId), isNull(users.emailVerifiedAt), isNull(users.disabledAt))
  })
  if (!user) {
    return null
  }
  const token = generateToken()
  const values = { email: user.email, tokenHash: hashToken(token), expiresAt: new Date(Date.now() + VALIDITY_MS) }
  await db.insert(emailVerifications).values({ userId, ...values }).onConflictDoUpdate({ target: emailVerifications.userId, set: values })
  return { email: user.email, token }
}

/** The link only counts for the address it was sent to: changing email again voids it. */
export async function verifyEmail(db: Db, token: string) {
  return db.transaction(async (tx) => {
    const [link] = await tx
      .delete(emailVerifications)
      .where(and(eq(emailVerifications.tokenHash, hashToken(token)), gt(emailVerifications.expiresAt, new Date())))
      .returning()
    const [user] = link
      ? await tx
          .update(users)
          .set({ emailVerifiedAt: new Date() })
          .where(and(eq(users.id, link.userId), eq(users.email, link.email), isNull(users.disabledAt)))
          .returning({ id: users.id, email: users.email })
      : []
    if (!user) {
      throw createError({ status: 400, message: 'Invalid or expired verification link' })
    }
    return user
  })
}
