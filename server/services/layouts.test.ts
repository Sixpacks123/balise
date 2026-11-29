import { describe, expect, it } from 'vitest'
import { addTestMember, createTestUser, createTestWorkspace, useTestDb } from '../../test/db'
import { emptyTableLayout } from '#shared/schemas/layouts'
import { getTableLayout, saveTableLayout } from './layouts'
import { createProject, updateProject } from './projects'

const db = useTestDb()

const empty = emptyTableLayout()

describe('table layouts', () => {
  it('keeps a layout per user, per project and for the workspace list', async () => {
    const owner = await createTestUser(db)
    const workspace = await createTestWorkspace(db, owner.id)
    const member = await addTestMember(db, workspace.id, 'member')
    const project = await createProject(db, owner.id, workspace.id, { key: 'LAY', name: 'Layout', description: '' })

    expect(await getTableLayout(db, owner.id, workspace.id, project.id)).toEqual(empty)
    const layout = { order: ['title', 'ref'], hidden: ['labels'], widths: { status: 180 } }
    await saveTableLayout(db, owner.id, workspace.id, project.id, layout)
    await saveTableLayout(db, owner.id, workspace.id, project.id, { ...layout, hidden: [] })
    await saveTableLayout(db, owner.id, workspace.id, null, { ...empty, hidden: ['labels'] })
    await saveTableLayout(db, owner.id, workspace.id, null, { ...empty, hidden: ['priority'] })

    expect(await getTableLayout(db, owner.id, workspace.id, project.id)).toEqual({ ...layout, hidden: [] })
    expect(await getTableLayout(db, owner.id, workspace.id, null)).toEqual({ ...empty, hidden: ['priority'] })
    expect(await getTableLayout(db, member.id, workspace.id, project.id)).toEqual(empty)
  })

  it('needs access to the project, and hides other workspaces', async () => {
    const owner = await createTestUser(db)
    const workspace = await createTestWorkspace(db, owner.id)
    const other = await createTestWorkspace(db, owner.id)
    const member = await addTestMember(db, workspace.id, 'member')
    const project = await createProject(db, owner.id, workspace.id, { key: 'PRIV', name: 'Private', description: '' })
    await updateProject(db, owner.id, workspace.id, project.id, { isPrivate: true })

    await expect(saveTableLayout(db, member.id, workspace.id, project.id, empty)).rejects.toMatchObject({ status: 404 })
    await expect(getTableLayout(db, owner.id, other.id, project.id)).rejects.toMatchObject({ status: 404 })
  })
})
