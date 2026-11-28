import { randomUUID } from 'node:crypto'
import { eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import { addTestMember, createTestUser, createTestWorkspace, useTestDb } from '../../test/db'
import { invitations, users } from '../db/schema'
import { getMemberRole } from './access'
import { acceptInvitation, cancelInvitation, describeInvitation, inviteMember, listInvitations } from './invitations'

const db = useTestDb()

async function invite(actorId: string, workspaceId: string, email = `${randomUUID()}@test.local`) {
  const result = await inviteMember(db, actorId, workspaceId, { email, role: 'member' })
  if (!result.invited) throw new Error('expected an invitation')
  return result
}

describe('invitations', () => {
  it('adds an existing account directly and invites an unknown email', async () => {
    const owner = await createTestUser(db)
    const workspace = await createTestWorkspace(db, owner.id)
    const existing = await createTestUser(db)

    expect(await inviteMember(db, owner.id, workspace.id, { email: existing.email, role: 'viewer' })).toMatchObject({ invited: false, member: { userId: existing.id, role: 'viewer' } })

    const { invitation, token } = await invite(owner.id, workspace.id)
    expect(await listInvitations(db, owner.id, workspace.id)).toEqual([expect.objectContaining({ id: invitation.id, email: invitation.email })])
    expect(await describeInvitation(db, token)).toMatchObject({ workspaceName: 'Test', email: invitation.email, hasAccount: false })
  })

  it('lets only admins and owners invite, and only owners invite an owner', async () => {
    const owner = await createTestUser(db)
    const workspace = await createTestWorkspace(db, owner.id)
    const admin = await addTestMember(db, workspace.id, 'admin')
    const member = await addTestMember(db, workspace.id, 'member')
    const email = `${randomUUID()}@test.local`

    await expect(inviteMember(db, member.id, workspace.id, { email, role: 'viewer' })).rejects.toMatchObject({ status: 403 })
    await expect(inviteMember(db, admin.id, workspace.id, { email, role: 'owner' })).rejects.toMatchObject({ status: 403 })
    await expect(listInvitations(db, member.id, workspace.id)).rejects.toMatchObject({ status: 403 })
    expect((await inviteMember(db, admin.id, workspace.id, { email, role: 'member' })).invited).toBe(true)
  })

  it('is accepted by the invited email only, once', async () => {
    const owner = await createTestUser(db)
    const workspace = await createTestWorkspace(db, owner.id)
    const stranger = await createTestUser(db)
    const { invitation, token } = await invite(owner.id, workspace.id)
    const [invited] = await db.insert(users).values({ email: invitation.email, name: 'Invited', passwordHash: 'x' }).returning()

    await expect(acceptInvitation(db, stranger.id, token)).rejects.toMatchObject({ status: 403 })
    await acceptInvitation(db, invited!.id, token)
    expect(await getMemberRole(db, workspace.id, invited!.id)).toBe('member')
    await expect(acceptInvitation(db, invited!.id, token)).rejects.toMatchObject({ status: 404 })
  })

  it('refuses expired and canceled invitations', async () => {
    const owner = await createTestUser(db)
    const workspace = await createTestWorkspace(db, owner.id)
    const expired = await invite(owner.id, workspace.id)
    const canceled = await invite(owner.id, workspace.id)

    await db.update(invitations).set({ expiresAt: new Date(Date.now() - 1000) }).where(eq(invitations.id, expired.invitation.id))
    await cancelInvitation(db, owner.id, workspace.id, canceled.invitation.id)

    await expect(describeInvitation(db, expired.token)).rejects.toMatchObject({ status: 404 })
    await expect(describeInvitation(db, canceled.token)).rejects.toMatchObject({ status: 404 })
  })
})
