import { randomUUID } from 'node:crypto'
import { eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import { createTestUser, useTestDb } from '../../test/db'
import { rateLimits, users } from '../db/schema'
import { getUserDetail, unlockUser } from './admin'
import { assertNotLocked, enforceRateLimit, hitRateLimit, recordFailedLogin } from './limits'
import { assertPasswordPolicy } from './password-policy'

const db = useTestDb()

describe('rate limits', () => {
  it('counts hits in a window and refuses past the limit', async () => {
    const key = `test:${randomUUID()}`
    await enforceRateLimit(db, key, 2, 60_000)
    await enforceRateLimit(db, key, 2, 60_000)
    await expect(enforceRateLimit(db, key, 2, 60_000)).rejects.toMatchObject({ status: 429 })

    await db.update(rateLimits).set({ resetAt: new Date(Date.now() - 1000) }).where(eq(rateLimits.key, key))
    expect((await hitRateLimit(db, key, 60_000)).count).toBe(1)
  })

  it('locks sign-in after too many failures until an admin unlocks it', async () => {
    const admin = await createTestUser(db)
    await db.update(users).set({ isAdmin: true }).where(eq(users.id, admin.id))
    const user = await createTestUser(db)

    for (let i = 0; i < 3; i++) {
      await recordFailedLogin(db, user.email)
    }
    await expect(assertNotLocked(db, user.email, 3)).rejects.toMatchObject({ status: 429 })
    expect((await getUserDetail(db, admin.id, user.id, { loginMaxAttempts: 3 })).locked).toBe(true)

    await unlockUser(db, admin.id, user.id)
    await expect(assertNotLocked(db, user.email, 3)).resolves.toBeUndefined()
  })
})

describe('password policy', () => {
  it('refuses short, common and email-like passwords', () => {
    expect(() => assertPasswordPolicy('short', { minLength: 8 })).toThrow(/at least 8/)
    expect(() => assertPasswordPolicy('Password123', { minLength: 8 })).toThrow(/too common/)
    expect(() => assertPasswordPolicy('ada@test.local', { minLength: 8, email: 'Ada@test.local' })).toThrow(/too common/)
    expect(() => assertPasswordPolicy('correct horse battery', { minLength: 12 })).not.toThrow()
  })
})
