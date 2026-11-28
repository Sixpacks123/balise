import { and, eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import { activityLog, members, users, workspaces } from '../db/schema'
import { addTestMember, createTestUser, createTestWorkspace, useTestDb } from '../../test/db'
import { assignWorkspaceOwner, deleteWorkspaceAsAdmin, joinWorkspaceAsAdmin, listAdminWorkspaces } from './admin-workspaces'
import { createProject } from './projects'

const db = useTestDb()

async function createAdmin() {
  const admin = await createTestUser(db)
  await db.update(users).set({ isAdmin: true }).where(eq(users.id, admin.id))
  return admin
}

describe('admin workspaces', () => {
  it('lists every workspace with owners and counts, for instance admins only', async () => {
    const admin = await createAdmin()
    const owner = await createTestUser(db)
    const workspace = await createTestWorkspace(db, owner.id)
    await addTestMember(db, workspace.id, 'member')
    await createProject(db, owner.id, workspace.id, { key: 'ADM', name: 'Admin', description: '' })

    const list = await listAdminWorkspaces(db, admin.id)
    const row = list.find(item => item.id === workspace.id)

    expect(row).toMatchObject({ members: 2, projects: 1, tasks: 0, myRole: null, owners: [{ id: owner.id, email: owner.email }] })
    expect(row!.lastActivityAt).toBeInstanceOf(Date)
    await expect(listAdminWorkspaces(db, owner.id)).rejects.toMatchObject({ status: 403 })
  })

  it('names a new owner only for an orphaned workspace', async () => {
    const admin = await createAdmin()
    const owner = await createTestUser(db)
    const workspace = await createTestWorkspace(db, owner.id)
    const member = await addTestMember(db, workspace.id, 'member')

    await expect(assignWorkspaceOwner(db, admin.id, workspace.id, member.email)).rejects.toMatchObject({ status: 409 })

    await db.update(users).set({ disabledAt: new Date() }).where(eq(users.id, owner.id))
    expect((await listAdminWorkspaces(db, admin.id)).find(item => item.id === workspace.id)!.owners).toEqual([])
    await expect(assignWorkspaceOwner(db, admin.id, workspace.id, 'nobody@test.local')).rejects.toMatchObject({ status: 404 })
    await assignWorkspaceOwner(db, admin.id, workspace.id, member.email)

    const row = await db.query.members.findFirst({ where: and(eq(members.workspaceId, workspace.id), eq(members.userId, member.id)) })
    expect(row!.role).toBe('owner')
    const logged = await db.query.activityLog.findFirst({ where: and(eq(activityLog.workspaceId, workspace.id), eq(activityLog.action, 'role_changed')) })
    expect(logged).toMatchObject({ actorId: admin.id, entityId: member.id })
  })

  it('lets an admin join a workspace as admin, once', async () => {
    const admin = await createAdmin()
    const owner = await createTestUser(db)
    const workspace = await createTestWorkspace(db, owner.id)

    await joinWorkspaceAsAdmin(db, admin.id, workspace.id)

    const row = await db.query.members.findFirst({ where: and(eq(members.workspaceId, workspace.id), eq(members.userId, admin.id)) })
    expect(row!.role).toBe('admin')
    await expect(joinWorkspaceAsAdmin(db, admin.id, workspace.id)).rejects.toMatchObject({ status: 409 })
  })

  it('deletes a workspace', async () => {
    const admin = await createAdmin()
    const owner = await createTestUser(db)
    const workspace = await createTestWorkspace(db, owner.id)

    await expect(deleteWorkspaceAsAdmin(db, owner.id, workspace.id)).rejects.toMatchObject({ status: 403 })
    await deleteWorkspaceAsAdmin(db, admin.id, workspace.id)

    expect(await db.query.workspaces.findFirst({ where: eq(workspaces.id, workspace.id) })).toBeUndefined()
    await expect(deleteWorkspaceAsAdmin(db, admin.id, workspace.id)).rejects.toMatchObject({ status: 404 })
  })
})
