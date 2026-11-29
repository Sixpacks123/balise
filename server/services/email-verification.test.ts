import { randomUUID } from 'node:crypto'
import { eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import { createTestUser, createTestWorkspace, useTestDb } from '../../test/db'
import { emailVerifications, users } from '../db/schema'
import { getMemberRole } from './access'
import { assignWorkspaceOwner } from './admin-workspaces'
import { createEmailVerification, verifyEmail } from './email-verification'
import { acceptInvitation, inviteMember } from './invitations'
import { addMember } from './members'
import { createPasswordReset, resetPassword } from './passwords'
import { signInWithSso } from './sso'
import { createUser, getProfile, updateProfile } from './users'

const db = useTestDb()

async function createUnverifiedUser() {
  const user = await createUser(db, { email: `${randomUUID()}@test.local`, name: 'Squatter', passwordHash: 'x' })
  return user!
}

describe('email verification', () => {
  it('verifies the email once with the link', async () => {
    const user = await createUnverifiedUser()
    expect(await getProfile(db, user.id)).toMatchObject({ emailVerified: false })

    const first = await createEmailVerification(db, user.id)
    const second = await createEmailVerification(db, user.id)
    await expect(verifyEmail(db, first!.token)).rejects.toMatchObject({ status: 400 })

    expect(await verifyEmail(db, second!.token)).toEqual({ id: user.id, email: user.email })
    expect(await getProfile(db, user.id)).toMatchObject({ emailVerified: true })
    await expect(verifyEmail(db, second!.token)).rejects.toMatchObject({ status: 400 })
    expect(await createEmailVerification(db, user.id)).toBeNull()
  })

  it('refuses an expired link and a link sent to a previous address', async () => {
    const user = await createUnverifiedUser()
    const expired = await createEmailVerification(db, user.id)
    await db.update(emailVerifications).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(emailVerifications.userId, user.id))
    await expect(verifyEmail(db, expired!.token)).rejects.toMatchObject({ status: 400 })

    const link = await createEmailVerification(db, user.id)
    await updateProfile(db, user.id, { name: 'Squatter', email: `${randomUUID()}@test.local` })
    await expect(verifyEmail(db, link!.token)).rejects.toMatchObject({ status: 400 })
  })

  it('asks to verify again after an email change, not after a rename', async () => {
    const user = await createTestUser(db)

    expect(await updateProfile(db, user.id, { name: 'Renamed', email: user.email })).toMatchObject({ emailVerified: true })
    expect(await updateProfile(db, user.id, { name: 'Renamed', email: `${randomUUID()}@test.local` })).toMatchObject({ emailVerified: false })
  })

  it('never adds an unverified account to a workspace without its invitation link', async () => {
    const owner = await createTestUser(db)
    const workspace = await createTestWorkspace(db, owner.id)
    const squatter = await createUnverifiedUser()
    const input = { email: squatter.email, role: 'admin' as const }

    await expect(addMember(db, owner.id, workspace.id, input)).rejects.toMatchObject({ status: 404 })
    const result = await inviteMember(db, owner.id, workspace.id, input)
    expect(result.invited).toBe(true)
    expect(await getMemberRole(db, workspace.id, squatter.id)).toBeNull()

    await acceptInvitation(db, squatter.id, result.invited ? result.token : '')
    expect(await getMemberRole(db, workspace.id, squatter.id)).toBe('admin')
    expect(await getProfile(db, squatter.id)).toMatchObject({ emailVerified: true })
  })

  it('does not hand an unverified account to a single sign-on user', async () => {
    const squatter = await createUnverifiedUser()
    const profile = { provider: 'oidc' as const, subject: randomUUID(), email: squatter.email, emailVerified: true, name: 'Ada' }

    await expect(signInWithSso(db, profile, { passwordHash: 'hash' })).rejects.toMatchObject({ status: 403 })

    await db.update(users).set({ emailVerifiedAt: new Date() }).where(eq(users.id, squatter.id))
    expect(await signInWithSso(db, profile, { passwordHash: 'hash' })).toMatchObject({ outcome: 'linked', user: { id: squatter.id } })
  })

  it('voids a reset link when the email changes, so it cannot verify another address', async () => {
    const attacker = await createUnverifiedUser()
    const token = await createPasswordReset(db, attacker.email)
    await updateProfile(db, attacker.id, { name: 'Squatter', email: `${randomUUID()}@test.local` })

    await expect(resetPassword(db, token!, 'new-hash')).rejects.toMatchObject({ status: 400 })
    expect(await getProfile(db, attacker.id)).toMatchObject({ emailVerified: false })
  })

  it('never makes an unverified account the owner of a workspace', async () => {
    const admin = await createTestUser(db)
    await db.update(users).set({ isAdmin: true }).where(eq(users.id, admin.id))
    const workspace = await createTestWorkspace(db, admin.id, 'member')
    const squatter = await createUnverifiedUser()

    await expect(assignWorkspaceOwner(db, admin.id, workspace.id, squatter.email)).rejects.toMatchObject({ status: 404 })
  })

  it('counts a password reset link as a proof of the address', async () => {
    const user = await createUnverifiedUser()
    const token = await createPasswordReset(db, user.email)

    await resetPassword(db, token!, 'new-hash')
    expect(await getProfile(db, user.id)).toMatchObject({ emailVerified: true })
  })
})
