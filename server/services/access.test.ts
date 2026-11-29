import { describe, expect, it } from 'vitest'
import { addTestMember, createTestUser, createTestWorkspace, useTestDb } from '../../test/db'
import { getMemberRole, getProjectRole, hasRole, projectReaderIds } from './access'
import { createProject, setProjectMember, updateProject } from './projects'

const db = useTestDb()

describe('access', () => {
  it('orders roles from viewer to owner', () => {
    expect(hasRole('owner', 'admin')).toBe(true)
    expect(hasRole('admin', 'admin')).toBe(true)
    expect(hasRole('member', 'admin')).toBe(false)
    expect(hasRole('viewer', 'member')).toBe(false)
  })

  it('returns the role only within the member\'s workspace', async () => {
    const user = await createTestUser(db)
    const other = await createTestUser(db)
    const workspace = await createTestWorkspace(db, user.id, 'admin')
    const otherWorkspace = await createTestWorkspace(db, other.id)

    expect(await getMemberRole(db, workspace.id, user.id)).toBe('admin')
    expect(await getMemberRole(db, otherWorkspace.id, user.id)).toBeNull()
  })

  it('lists the readers of a project by the rules of getProjectRole', async () => {
    const owner = await createTestUser(db)
    const workspace = await createTestWorkspace(db, owner.id)
    const project = await createProject(db, owner.id, workspace.id, { key: 'SEC', name: 'Secret', description: '' })
    await updateProject(db, owner.id, workspace.id, project.id, { isPrivate: true })
    const [admin, insider, outsider, guest] = await Promise.all([addTestMember(db, workspace.id, 'admin'), addTestMember(db, workspace.id, 'member'), addTestMember(db, workspace.id, 'member'), addTestMember(db, workspace.id, 'guest')])
    await setProjectMember(db, owner.id, workspace.id, project.id, insider.id, 'member')

    const readers = await projectReaderIds(db, workspace.id, project.id)
    expect(readers.sort()).toEqual([owner.id, admin.id, insider.id].sort())
    for (const user of [owner, admin, insider, outsider, guest]) {
      expect(!!await getProjectRole(db, workspace.id, project.id, user.id)).toBe(readers.includes(user.id))
    }
  })
})
