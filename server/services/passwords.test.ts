import { eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import { createTestUser, useTestDb } from '../../test/db'
import { passwordResets, users } from '../db/schema'
import { createPasswordReset, resetPassword } from './passwords'

const db = useTestDb()

describe('password reset', () => {
  it('resets the password once with a valid link', async () => {
    const user = await createTestUser(db)
    const token = await createPasswordReset(db, user.email)

    expect((await resetPassword(db, token!, 'new-hash')).id).toBe(user.id)
    expect((await db.query.users.findFirst({ where: eq(users.id, user.id) }))!.passwordHash).toBe('new-hash')
    await expect(resetPassword(db, token!, 'other')).rejects.toMatchObject({ status: 400 })
  })

  it('ignores unknown emails, expired links and replaced links', async () => {
    const user = await createTestUser(db)

    expect(await createPasswordReset(db, 'nobody@test.local')).toBeNull()

    const first = await createPasswordReset(db, user.email)
    const second = await createPasswordReset(db, user.email)
    await expect(resetPassword(db, first!, 'x')).rejects.toMatchObject({ status: 400 })

    await db.update(passwordResets).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(passwordResets.userId, user.id))
    await expect(resetPassword(db, second!, 'x')).rejects.toMatchObject({ status: 400 })
  })
})
