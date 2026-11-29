import { randomUUID } from 'node:crypto'
import { eq } from 'drizzle-orm'
import { afterEach, describe, expect, it } from 'vitest'
import { createTestUser, createTestWorkspace, useTestDb } from '../../test/db'
import { instanceSettings, members, userIdentities, users } from '../db/schema'
import { canSignInWithPassword, getUserDetail, removeUserIdentity, updateInstanceSettings } from './admin'
import { inviteMember } from './invitations'
import { signInWithSso, type SsoProfile } from './sso'
import { registerUser } from './users'

const db = useTestDb()

function profile(input: Partial<SsoProfile> = {}): SsoProfile {
  return { provider: 'oidc', subject: randomUUID(), email: `${randomUUID()}@test.local`, emailVerified: true, name: 'Ada', ...input }
}

async function setMode(registration: 'open' | 'invite' | 'closed') {
  await db.insert(instanceSettings).values({ id: 1, registration }).onConflictDoUpdate({ target: instanceSettings.id, set: { registration } })
}

const options = { passwordHash: 'hash' }

afterEach(async () => {
  await db.insert(instanceSettings).values({ id: 1 }).onConflictDoUpdate({ target: instanceSettings.id, set: { registration: 'open', passwordLogin: 'all' } })
})

describe('single sign-on', () => {
  it('creates an account on first sign-in, then finds it by identity', async () => {
    const input = profile()
    const first = await signInWithSso(db, input, options)
    expect(first).toMatchObject({ outcome: 'created', user: { email: input.email, name: 'Ada' } })

    const second = await signInWithSso(db, { ...input, email: 'changed@test.local' }, options)
    expect(second).toMatchObject({ outcome: 'signed_in', user: { id: first.user.id } })
  })

  it('links an existing account by verified email only', async () => {
    const existing = await createTestUser(db)
    await expect(signInWithSso(db, profile({ email: existing.email, emailVerified: false }), options)).rejects.toMatchObject({ status: 403 })

    const linked = await signInWithSso(db, profile({ provider: 'gitlab', email: existing.email.toUpperCase() }), options)
    expect(linked).toMatchObject({ outcome: 'linked', user: { id: existing.id } })
    const identities = await db.select().from(userIdentities).where(eq(userIdentities.userId, existing.id))
    expect(identities).toMatchObject([{ provider: 'gitlab' }])
  })

  it('refuses a disabled account', async () => {
    const existing = await createTestUser(db)
    await db.update(users).set({ disabledAt: new Date() }).where(eq(users.id, existing.id))
    await expect(signInWithSso(db, profile({ email: existing.email }), options)).rejects.toMatchObject({ status: 403 })
  })

  it('follows the registration mode for new accounts', async () => {
    await setMode('closed')
    await expect(signInWithSso(db, profile(), options)).rejects.toMatchObject({ status: 403 })

    await setMode('invite')
    await expect(signInWithSso(db, profile(), options)).rejects.toMatchObject({ status: 403 })

    const owner = await createTestUser(db)
    const workspace = await createTestWorkspace(db, owner.id)
    const email = `${randomUUID()}@test.local`
    await inviteMember(db, owner.id, workspace.id, { email, role: 'member' })

    const { user, outcome } = await signInWithSso(db, profile({ email }), options)
    expect(outcome).toBe('created')
    const [member] = await db.select().from(members).where(eq(members.userId, user.id))
    expect(member).toMatchObject({ workspaceId: workspace.id, role: 'member' })
  })

  it('restricts password sign-up once single sign-on is the only method', async () => {
    const admin = await createTestUser(db)
    await db.update(users).set({ isAdmin: true }).where(eq(users.id, admin.id))

    await expect(updateInstanceSettings(db, admin.id, { passwordLogin: 'admins' }, { ssoEnabled: false })).rejects.toMatchObject({ status: 400 })
    expect(await canSignInWithPassword(db, { isAdmin: false })).toBe(true)
    expect(await updateInstanceSettings(db, admin.id, { passwordLogin: 'admins' }, { ssoEnabled: true })).toMatchObject({ passwordLogin: 'admins' })
    expect(await canSignInWithPassword(db, { isAdmin: false })).toBe(false)
    expect(await canSignInWithPassword(db, { isAdmin: true })).toBe(true)
    await expect(registerUser(db, { email: `${randomUUID()}@test.local`, name: 'A', passwordHash: 'x' })).rejects.toMatchObject({ status: 403 })
  })

  it('lets an instance admin unlink an identity', async () => {
    const admin = await createTestUser(db)
    await db.update(users).set({ isAdmin: true }).where(eq(users.id, admin.id))
    const { user } = await signInWithSso(db, profile(), options)
    const detail = await getUserDetail(db, admin.id, user.id, { loginMaxAttempts: 10 })
    expect(detail.identities).toMatchObject([{ provider: 'oidc' }])

    await expect(removeUserIdentity(db, user.id, user.id, detail.identities[0]!.id)).rejects.toMatchObject({ status: 403 })
    await removeUserIdentity(db, admin.id, user.id, detail.identities[0]!.id)
    expect((await getUserDetail(db, admin.id, user.id, { loginMaxAttempts: 10 })).identities).toEqual([])
  })
})
