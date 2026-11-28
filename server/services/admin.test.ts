import { randomUUID } from 'node:crypto'
import { eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import { addTestMember, createTestUser, createTestWorkspace, useTestDb } from '../../test/db'
import { users } from '../db/schema'
import { getMemberRole } from './access'
import { createResetLinkForUser, createUserByAdmin, deleteUser, getUserDetail, listUsers, updateInstanceSettings, updateUser } from './admin'
import { resetPassword } from './passwords'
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

    await expect(listUsers(db, user.id, { offset: 0, limit: 10 })).rejects.toMatchObject({ status: 403 })
    await expect(updateUser(db, user.id, other.id, { disabled: true })).rejects.toMatchObject({ status: 403 })
    await expect(updateInstanceSettings(db, user.id, { registration: 'closed' }, { ssoEnabled: false })).rejects.toMatchObject({ status: 403 })
  })

  it('disables an account, which cuts its workspace access and API tokens', async () => {
    const admin = await createAdmin()
    const user = await createTestUser(db)
    const workspace = await createTestWorkspace(db, user.id)
    const { token } = await createApiToken(db, user.id, workspace.id, { name: 'cli', scopes: ['read'] })

    expect((await listUsers(db, admin.id, { q: user.email, offset: 0, limit: 10 })).items).toEqual(expect.arrayContaining([expect.objectContaining({ id: user.id, disabledAt: null })]))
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

  it('searches and filters users with pagination', async () => {
    const admin = await createAdmin()
    const marker = randomUUID().slice(0, 8)
    for (const name of ['Alice', 'Bob', 'Carol']) {
      await db.insert(users).values({ email: `${name.toLowerCase()}-${marker}@test.local`, name: `${name} ${marker}`, passwordHash: 'x' })
    }
    const [bob] = await db.update(users).set({ disabledAt: new Date() }).where(eq(users.email, `bob-${marker}@test.local`)).returning()

    const page = await listUsers(db, admin.id, { q: marker, offset: 0, limit: 2 })
    expect(page.total).toBe(3)
    expect(page.items.map(u => u.name)).toEqual([`Alice ${marker}`, `Bob ${marker}`])
    expect((await listUsers(db, admin.id, { q: marker, status: 'disabled', offset: 0, limit: 10 })).items.map(u => u.id)).toEqual([bob!.id])
    expect((await listUsers(db, admin.id, { q: marker, status: 'active', offset: 0, limit: 10 })).total).toBe(2)
  })

  it('creates an account with a link to choose the password, and shows its details', async () => {
    const admin = await createAdmin()
    const email = `${randomUUID()}@test.local`

    const { user, token } = await createUserByAdmin(db, admin.id, { email, name: 'New', passwordHash: 'x' })
    await expect(createUserByAdmin(db, admin.id, { email, name: 'Again', passwordHash: 'x' })).rejects.toMatchObject({ status: 409 })
    expect((await resetPassword(db, token, 'chosen')).id).toBe(user.id)

    const workspace = await createTestWorkspace(db, user.id, 'member')
    const detail = await getUserDetail(db, admin.id, user.id, { loginMaxAttempts: 10 })
    expect(detail.workspaces).toEqual([{ id: workspace.id, name: 'Test', role: 'member' }])
    expect(detail).toMatchObject({ email, locked: false, tokens: [], sessions: [] })
    expect((await createResetLinkForUser(db, admin.id, user.id)).email).toBe(email)
  })

  it('deletes an account unless it is the sole owner of a workspace', async () => {
    const admin = await createAdmin()
    const owner = await createTestUser(db)
    const workspace = await createTestWorkspace(db, owner.id)

    await expect(deleteUser(db, admin.id, owner.id)).rejects.toMatchObject({ status: 409 })
    await expect(deleteUser(db, admin.id, admin.id)).rejects.toMatchObject({ status: 409 })

    const coOwner = await addTestMember(db, workspace.id, 'owner')
    await deleteUser(db, admin.id, owner.id)
    expect(await db.query.users.findFirst({ where: eq(users.id, owner.id) })).toBeUndefined()
    expect(await getMemberRole(db, workspace.id, coOwner.id)).toBe('owner')
  })
})
