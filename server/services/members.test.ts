import { describe, expect, it } from 'vitest'
import { createTestUser, createTestWorkspace, useTestDb } from '../../test/db'
import { members } from '../db/schema'
import { addMember, listMembers, removeMember, updateMemberRole } from './members'

const db = useTestDb()

async function setup() {
  const owner = await createTestUser(db)
  const admin = await createTestUser(db)
  const member = await createTestUser(db)
  const workspace = await createTestWorkspace(db, owner.id)
  await db.insert(members).values([
    { workspaceId: workspace.id, userId: admin.id, role: 'admin' },
    { workspaceId: workspace.id, userId: member.id, role: 'member' }
  ])
  return { owner, admin, member, workspace }
}

describe('members', () => {
  it('orders members of the same name by email', async () => {
    const { owner, workspace } = await setup()

    const emails = (await listMembers(db, owner.id, workspace.id)).map(member => member.email)
    expect(emails).toEqual([...emails].sort())
  })

  it('lets an admin add an existing user by email', async () => {
    const { admin, workspace } = await setup()
    const newcomer = await createTestUser(db)

    expect(await addMember(db, admin.id, workspace.id, { email: newcomer.email, role: 'viewer' })).toMatchObject({ userId: newcomer.id, role: 'viewer' })
    await expect(addMember(db, admin.id, workspace.id, { email: newcomer.email, role: 'viewer' })).rejects.toMatchObject({ status: 409 })
    await expect(addMember(db, admin.id, workspace.id, { email: 'nobody@test.local', role: 'viewer' })).rejects.toMatchObject({ status: 404 })
  })

  it('refuses member management to a member and owner changes to an admin', async () => {
    const { owner, admin, member, workspace } = await setup()
    const newcomer = await createTestUser(db)

    await expect(addMember(db, member.id, workspace.id, { email: newcomer.email, role: 'viewer' })).rejects.toMatchObject({ status: 403 })
    await expect(addMember(db, admin.id, workspace.id, { email: newcomer.email, role: 'owner' })).rejects.toMatchObject({ status: 403 })
    await expect(updateMemberRole(db, admin.id, workspace.id, owner.id, 'member')).rejects.toMatchObject({ status: 403 })
    await expect(removeMember(db, admin.id, workspace.id, owner.id)).rejects.toMatchObject({ status: 403 })
  })

  it('hides a workspace from a non-member', async () => {
    const { workspace } = await setup()
    const outsider = await createTestUser(db)

    await expect(listMembers(db, outsider.id, workspace.id)).rejects.toMatchObject({ status: 404 })
  })

  it('keeps at least one owner', async () => {
    const { owner, workspace } = await setup()

    await expect(updateMemberRole(db, owner.id, workspace.id, owner.id, 'admin')).rejects.toMatchObject({ status: 409 })
    await expect(removeMember(db, owner.id, workspace.id, owner.id)).rejects.toMatchObject({ status: 409 })
  })

  it('lets a member leave and an admin change a role', async () => {
    const { admin, member, workspace } = await setup()

    await updateMemberRole(db, admin.id, workspace.id, member.id, 'viewer')
    expect((await listMembers(db, admin.id, workspace.id)).find(m => m.userId === member.id)?.role).toBe('viewer')
    await removeMember(db, member.id, workspace.id, member.id)
    expect((await listMembers(db, admin.id, workspace.id)).some(m => m.userId === member.id)).toBe(false)
  })
})
