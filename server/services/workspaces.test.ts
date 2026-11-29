import { describe, expect, it } from 'vitest'
import { addTestMember, createTestUser, useTestDb } from '../../test/db'
import { getMemberRole } from './access'
import { createWorkspace, deleteWorkspace, listWorkspacesForUser, renameWorkspace, transferOwnership } from './workspaces'

const db = useTestDb()

describe('workspaces', () => {
  it('makes the creator owner and lists only the user\'s workspaces', async () => {
    const user = await createTestUser(db)
    const other = await createTestUser(db)
    const workspace = await createWorkspace(db, user.id, { name: 'Équipe Produit', locale: 'en' })
    await createWorkspace(db, other.id, { name: 'Other', locale: 'en' })

    expect(workspace.slug).toMatch(/^equipe-produit-[0-9a-f]{6}$/)
    expect(await getMemberRole(db, workspace.id, user.id)).toBe('owner')
    expect(await listWorkspacesForUser(db, user.id)).toEqual([{ id: workspace.id, name: 'Équipe Produit', slug: workspace.slug, role: 'owner' }])
  })
})

describe('workspace settings', () => {
  it('lets admins rename, and only owners transfer or delete', async () => {
    const owner = await createTestUser(db)
    const workspace = await createWorkspace(db, owner.id, { name: 'Old', locale: 'en' })
    const admin = await addTestMember(db, workspace.id, 'admin')
    const member = await addTestMember(db, workspace.id, 'member')

    await expect(renameWorkspace(db, member.id, workspace.id, { name: 'New' })).rejects.toMatchObject({ status: 403 })
    expect(await renameWorkspace(db, admin.id, workspace.id, { name: 'New' })).toEqual({ id: workspace.id, name: 'New' })

    await expect(transferOwnership(db, admin.id, workspace.id, { userId: member.id })).rejects.toMatchObject({ status: 403 })
    await expect(deleteWorkspace(db, admin.id, workspace.id)).rejects.toMatchObject({ status: 403 })
  })

  it('transfers ownership to a member and keeps the old owner as admin', async () => {
    const owner = await createTestUser(db)
    const workspace = await createWorkspace(db, owner.id, { name: 'Team', locale: 'en' })
    const member = await addTestMember(db, workspace.id, 'member')
    const outsider = await createTestUser(db)

    await expect(transferOwnership(db, owner.id, workspace.id, { userId: outsider.id })).rejects.toMatchObject({ status: 404 })
    await transferOwnership(db, owner.id, workspace.id, { userId: member.id })

    expect(await getMemberRole(db, workspace.id, member.id)).toBe('owner')
    expect(await getMemberRole(db, workspace.id, owner.id)).toBe('admin')
  })

  it('deletes the workspace and everything in it', async () => {
    const owner = await createTestUser(db)
    const workspace = await createWorkspace(db, owner.id, { name: 'Gone', locale: 'en' })

    await deleteWorkspace(db, owner.id, workspace.id)

    expect(await listWorkspacesForUser(db, owner.id)).toEqual([])
    expect(await getMemberRole(db, workspace.id, owner.id)).toBeNull()
  })
})
