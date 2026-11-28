import { eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import { createTestUser, createTestWorkspace, useTestDb } from '../../test/db'
import { users } from '../db/schema'
import { getMemberRole } from './access'
import { listUsers, setRegistrationMode, updateUser } from './admin'
import { createApiToken, resolveApiToken } from './tokens'

const db = useTestDb()

async function createAdmin() {
  const admin = await createTestUser(db)
  await db.update(users).set({ isAdmin: true }).where(eq(users.id, admin.id))
  return admin
}

describe('instance administration', () => {
  it('is reserved to instance admins', async () => {
    const user = await createTestUser(db)
    const other = await createTestUser(db)

    await expect(listUsers(db, user.id)).rejects.toMatchObject({ status: 403 })
    await expect(updateUser(db, user.id, other.id, { disabled: true })).rejects.toMatchObject({ status: 403 })
    await expect(setRegistrationMode(db, user.id, 'closed')).rejects.toMatchObject({ status: 403 })
  })

  it('disables an account, which cuts its workspace access and API tokens', async () => {
    const admin = await createAdmin()
    const user = await createTestUser(db)
    const workspace = await createTestWorkspace(db, user.id)
    const { token } = await createApiToken(db, user.id, workspace.id, { name: 'cli', scopes: ['read'] })

    expect(await listUsers(db, admin.id)).toEqual(expect.arrayContaining([expect.objectContaining({ id: user.id, disabledAt: null })]))
    await updateUser(db, admin.id, user.id, { disabled: true })

    expect(await getMemberRole(db, workspace.id, user.id)).toBeNull()
    expect(await resolveApiToken(db, token)).toBeNull()

    await updateUser(db, admin.id, user.id, { disabled: false })
    expect(await getMemberRole(db, workspace.id, user.id)).toBe('owner')
  })

  it('refuses to change the admin\'s own account', async () => {
    const admin = await createAdmin()

    await expect(updateUser(db, admin.id, admin.id, { isAdmin: false })).rejects.toMatchObject({ status: 409 })
  })
})
