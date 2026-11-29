import { randomUUID } from 'node:crypto'
import { eq } from 'drizzle-orm'
import { afterEach, describe, expect, it } from 'vitest'
import { createTestUser, createTestWorkspace, useTestDb } from '../../test/db'
import { instanceSettings, users } from '../db/schema'
import { getMemberRole } from './access'
import { inviteMember } from './invitations'
import { createUser, findUserByEmail, getProfile, registerUser, updateProfile } from './users'

const db = useTestDb()

function newEmail() {
  return `${randomUUID()}@test.local`
}

async function setMode(registration: 'open' | 'invite' | 'closed') {
  await db.insert(instanceSettings).values({ id: 1, registration }).onConflictDoUpdate({ target: instanceSettings.id, set: { registration } })
}

afterEach(() => setMode('open'))

describe('users', () => {
  it('creates a user and refuses a second one with the same email', async () => {
    const email = newEmail()
    const user = await createUser(db, { email, name: 'Ada', passwordHash: 'hash' })

    expect(user).toMatchObject({ email, name: 'Ada', isAdmin: false })
    expect(await createUser(db, { email, name: 'Other', passwordHash: 'hash' })).toBeNull()
    expect((await findUserByEmail(db, email))?.id).toBe(user!.id)
  })

  it('follows the registration mode of the instance', async () => {
    await setMode('closed')
    await expect(registerUser(db, { email: newEmail(), name: 'A', passwordHash: 'x' })).rejects.toMatchObject({ status: 403 })

    await setMode('invite')
    await expect(registerUser(db, { email: newEmail(), name: 'A', passwordHash: 'x' })).rejects.toMatchObject({ status: 403 })

    const owner = await createTestUser(db)
    const workspace = await createTestWorkspace(db, owner.id)
    const email = newEmail()
    const invitation = await inviteMember(db, owner.id, workspace.id, { email, role: 'member' })
    if (!invitation.invited) throw new Error('expected an invitation')

    await expect(registerUser(db, { email: newEmail(), name: 'A', passwordHash: 'x', invitationToken: invitation.token })).rejects.toMatchObject({ status: 403 })
    const user = await registerUser(db, { email, name: 'Invited', passwordHash: 'x', invitationToken: invitation.token })
    expect(await getMemberRole(db, workspace.id, user.id)).toBe('member')
    await expect(registerUser(db, { email: newEmail(), name: 'A', passwordHash: 'x', invitationToken: invitation.token })).rejects.toMatchObject({ status: 404 })

    await setMode('open')
    expect(await registerUser(db, { email: newEmail(), name: 'Open', passwordHash: 'x' })).toMatchObject({ name: 'Open' })
  })

  it('updates the profile and refuses an email already taken', async () => {
    const user = await createTestUser(db)
    const other = await createTestUser(db)
    const email = newEmail()

    expect(await updateProfile(db, user.id, { name: 'Grace', email })).toMatchObject({ name: 'Grace', email })
    await expect(updateProfile(db, user.id, { name: 'Grace', email: other.email })).rejects.toMatchObject({ status: 409 })
  })

  it('keeps a changed email within the allowed domains', async () => {
    const user = await createTestUser(db)

    // Rolled back: the setting is shared by every test file.
    await expect(db.transaction(async (tx) => {
      const allowedEmailDomains = ['corp.test']
      await tx.insert(instanceSettings).values({ id: 1, allowedEmailDomains }).onConflictDoUpdate({ target: instanceSettings.id, set: { allowedEmailDomains } })
      await expect(updateProfile(tx, user.id, { name: 'Grace', email: newEmail() })).rejects.toMatchObject({ status: 403 })
      expect(await updateProfile(tx, user.id, { name: 'Grace', email: user.email })).toMatchObject({ name: 'Grace' })
      expect(await updateProfile(tx, user.id, { name: 'Grace', email: `${randomUUID()}@corp.test` })).toMatchObject({ name: 'Grace' })
      tx.rollback()
    })).rejects.toThrow('Rollback')
  })

  it('treats a disabled account as gone', async () => {
    const user = await createTestUser(db)
    await db.update(users).set({ disabledAt: new Date() }).where(eq(users.id, user.id))

    await expect(getProfile(db, user.id)).rejects.toMatchObject({ status: 401 })
  })
})
