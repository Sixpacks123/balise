import { describe, expect, it } from 'vitest'
import { addTestMember, createTestUser, createTestWorkspace, useTestDb } from '../../test/db'
import { createProject, getProjectByKey, listProjects, updateProject } from './projects'

const db = useTestDb()

describe('projects', () => {
  it('lets an admin create a project with a unique key', async () => {
    const owner = await createTestUser(db)
    const workspace = await createTestWorkspace(db, owner.id)

    const project = await createProject(db, owner.id, workspace.id, { key: 'BAL', name: 'Balise', description: '' })
    expect(project).toMatchObject({ key: 'BAL', name: 'Balise', archivedAt: null })
    await expect(createProject(db, owner.id, workspace.id, { key: 'BAL', name: 'Other', description: '' })).rejects.toMatchObject({ status: 409 })
    expect((await getProjectByKey(db, owner.id, workspace.id, 'bal')).id).toBe(project.id)
  })

  it('refuses project management to a member', async () => {
    const owner = await createTestUser(db)
    const workspace = await createTestWorkspace(db, owner.id)
    const member = await addTestMember(db, workspace.id, 'member')

    await expect(createProject(db, member.id, workspace.id, { key: 'NOPE', name: 'Nope', description: '' })).rejects.toMatchObject({ status: 403 })
  })

  it('hides archived projects and projects of other workspaces', async () => {
    const owner = await createTestUser(db)
    const workspace = await createTestWorkspace(db, owner.id)
    const other = await createTestWorkspace(db, owner.id)
    const project = await createProject(db, owner.id, workspace.id, { key: 'OLD', name: 'Old', description: '' })
    await createProject(db, owner.id, other.id, { key: 'ELSE', name: 'Elsewhere', description: '' })

    await updateProject(db, owner.id, workspace.id, project.id, { archived: true })
    expect(await listProjects(db, owner.id, workspace.id)).toEqual([])
    expect((await listProjects(db, owner.id, workspace.id, { includeArchived: true })).map(p => p.key)).toEqual(['OLD'])
    await expect(updateProject(db, owner.id, other.id, project.id, { name: 'Moved' })).rejects.toMatchObject({ status: 404 })
  })
})
