import { describe, expect, it } from 'vitest'
import { addTestMember, createTestUser, createTestWorkspace, useTestDb } from '../../test/db'
import { createCycle, createRelease } from './planning'
import { createProject, getProjectByKey, listProjects, updateProject } from './projects'
import { createTask, updateTask } from './tasks'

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

  it('turns off cycles and releases in a general project, without deleting them', async () => {
    const owner = await createTestUser(db)
    const workspace = await createTestWorkspace(db, owner.id)
    const project = await createProject(db, owner.id, workspace.id, { key: 'OPS', name: 'Ops', description: '' })
    expect(project.kind).toBe('development')
    const cycle = await createCycle(db, owner.id, workspace.id, { projectId: project.id, name: 'Sprint 1', startDate: '2026-12-01', endDate: '2026-12-14' })
    const release = await createRelease(db, owner.id, workspace.id, { projectId: project.id, name: 'v1', description: '', targetDate: null })
    const task = await createTask(db, owner.id, workspace.id, { projectId: project.id, parentId: null, title: 'Plan', description: '', status: 'todo', priority: 'none', assigneeId: null, dueDate: null, recurrence: null, labelIds: [], milestoneId: null, cycleId: cycle.id, releaseIds: [release.id] })
    const shared = await createCycle(db, owner.id, workspace.id, { projectId: null, name: 'Shared', startDate: '2026-12-01', endDate: '2026-12-14' })

    expect(await updateProject(db, owner.id, workspace.id, project.id, { kind: 'general' })).toMatchObject({ kind: 'general' })

    await expect(createCycle(db, owner.id, workspace.id, { projectId: project.id, name: 'Sprint 2', startDate: '2026-12-15', endDate: '2026-12-28' })).rejects.toMatchObject({ status: 400 })
    await expect(createRelease(db, owner.id, workspace.id, { projectId: project.id, name: 'v2', description: '', targetDate: null })).rejects.toMatchObject({ status: 400 })
    await expect(updateTask(db, owner.id, workspace.id, task.id, { cycleId: shared.id })).rejects.toMatchObject({ status: 400 })
    await expect(updateTask(db, owner.id, workspace.id, task.id, { releaseIds: [release.id] })).rejects.toMatchObject({ status: 400 })
    expect(await updateTask(db, owner.id, workspace.id, task.id, { title: 'Still editable' })).toMatchObject({ cycleId: cycle.id, releaseIds: [release.id] })

    await updateProject(db, owner.id, workspace.id, project.id, { kind: 'development' })
    expect(await updateTask(db, owner.id, workspace.id, task.id, { cycleId: shared.id })).toMatchObject({ cycleId: shared.id })
  })

  it('creates a general project', async () => {
    const owner = await createTestUser(db)
    const workspace = await createTestWorkspace(db, owner.id)
    const project = await createProject(db, owner.id, workspace.id, { key: 'EVT', name: 'Event', description: '', kind: 'general' })

    await expect(createTask(db, owner.id, workspace.id, { projectId: project.id, parentId: null, title: 'Venue', description: '', status: 'todo', priority: 'none', assigneeId: null, dueDate: null, recurrence: null, labelIds: [], milestoneId: null, cycleId: null, releaseIds: [] })).resolves.toMatchObject({ ref: 'EVT-1' })
  })
})
