import { eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import { createTestUser, useTestDb } from '../../test/db'
import { sessions, users } from '../db/schema'
import { listUserSessions, revokeUserSessions, updateUser } from './admin'
import { createPasswordReset, resetPassword } from './passwords'
import { createSession, listSessions, resolveSession, revokeSession, revokeSessions } from './sessions'
import { setPassword } from './users'

const db = useTestDb()
const client = { ip: '127.0.0.1', userAgent: 'vitest' }

async function createAdmin() {
  const admin = await createTestUser(db)
  await db.update(users).set({ isAdmin: true }).where(eq(users.id, admin.id))
  return admin
}

describe('sessions', () => {
  it('resolves a live session of its own user only', async () => {
    const user = await createTestUser(db)
    const other = await createTestUser(db)
    const id = await createSession(db, user.id, client, 30)

    expect(await resolveSession(db, id, user.id)).toBeTruthy()
    expect(await resolveSession(db, id, other.id)).toBeNull()

    await db.update(sessions).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(sessions.id, id))
    expect(await resolveSession(db, id, user.id)).toBeNull()
  })

  it('lists and revokes sessions', async () => {
    const user = await createTestUser(db)
    const current = await createSession(db, user.id, client, 30)
    const other = await createSession(db, user.id, client, 30)

    expect((await listSessions(db, user.id, current)).map(s => [s.id, s.current]).sort()).toEqual([[current, true], [other, false]].sort())
    await expect(revokeSession(db, (await createTestUser(db)).id, other)).rejects.toMatchObject({ status: 404 })

    expect(await revokeSessions(db, user.id, { except: current })).toBe(1)
    expect(await resolveSession(db, current, user.id)).toBeTruthy()
    expect(await resolveSession(db, other, user.id)).toBeNull()
  })

  it('ends other sessions when the password changes, and all of them on reset', async () => {
    const user = await createTestUser(db)
    const current = await createSession(db, user.id, client, 30)
    const other = await createSession(db, user.id, client, 30)

    await setPassword(db, user.id, 'new', { keepSessionId: current })
    expect([await resolveSession(db, current, user.id), await resolveSession(db, other, user.id)]).toEqual([expect.anything(), null])

    const token = await createPasswordReset(db, user.email)
    await resetPassword(db, token!, 'newer')
    expect(await resolveSession(db, current, user.id)).toBeNull()
  })

  it('lets an instance admin force a logout, and disabling ends the sessions', async () => {
    const admin = await createAdmin()
    const user = await createTestUser(db)
    const first = await createSession(db, user.id, client, 30)

    expect(await listUserSessions(db, admin.id, user.id)).toHaveLength(1)
    await expect(revokeUserSessions(db, user.id, admin.id)).rejects.toMatchObject({ status: 403 })
    expect(await revokeUserSessions(db, admin.id, user.id)).toEqual({ revoked: 1 })
    expect(await resolveSession(db, first, user.id)).toBeNull()

    const second = await createSession(db, user.id, client, 30)
    await updateUser(db, admin.id, user.id, { disabled: true })
    expect(await listSessions(db, user.id)).toEqual([])
    expect(await resolveSession(db, second, user.id)).toBeNull()
  })
})
