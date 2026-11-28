import { describe, expect, it } from 'vitest'
import type { CreateTaskInput } from '#shared/schemas/tasks'
import { addTestMember, createTestUser, createTestWorkspace, useTestDb } from '../../test/db'
import { listActivity } from './activity'
import { addComment } from './comments'
import { removeMember, updateMemberRole } from './members'
import { createMilestone } from './planning'
import { createProject, listProjectMembers, listProjects, removeProjectMember, setProjectMember, updateProject } from './projects'
import { search } from './search'
import { createTask, listTasks } from './tasks'

const db = useTestDb()

const base: Omit<CreateTaskInput, 'projectId' | 'title'> = { parentId: null, description: '', status: 'todo', priority: 'none', assigneeId: null, dueDate: null, recurrence: null, labelIds: [], milestoneId: null, cycleId: null, releaseIds: [] }

async function setup() {
  const owner = await createTestUser(db)
  const workspace = await createTestWorkspace(db, owner.id)
  const project = await createProject(db, owner.id, workspace.id, { key: 'SEC', name: 'Secret', description: '' })
  const task = await createTask(db, owner.id, workspace.id, { ...base, projectId: project.id, title: 'Hidden plan' })
  await updateProject(db, owner.id, workspace.id, project.id, { isPrivate: true })
  return { owner, workspace, project, task }
}

describe('project roles', () => {
  it('hides a private project from members who are not in it', async () => {
    const { owner, workspace, project, task } = await setup()
    const member = await addTestMember(db, workspace.id, 'member')
    const admin = await addTestMember(db, workspace.id, 'admin')

    expect(await listProjects(db, member.id, workspace.id)).toEqual([])
    expect(await listTasks(db, member.id, workspace.id, { limit: 50 })).toEqual([])
    expect((await search(db, member.id, workspace.id, { q: 'Hidden', limit: 8 })).tasks).toEqual([])
    await expect(createTask(db, member.id, workspace.id, { ...base, projectId: project.id, title: 'Sneaky' })).rejects.toMatchObject({ status: 404 })
    await expect(addComment(db, member.id, workspace.id, task.id, 'Hi')).rejects.toMatchObject({ status: 404 })
    await expect(createMilestone(db, member.id, workspace.id, { projectId: project.id, name: 'M1', description: '', targetDate: null })).rejects.toMatchObject({ status: 404 })
    expect((await listActivity(db, member.id, workspace.id, { limit: 50 })).filter(entry => entry.entityId === task.id || entry.entityId === project.id)).toEqual([])
    expect(await listProjects(db, admin.id, workspace.id)).toHaveLength(1)

    await setProjectMember(db, owner.id, workspace.id, project.id, member.id, 'member')

    expect(await listProjects(db, member.id, workspace.id)).toEqual([expect.objectContaining({ id: project.id, isPrivate: true, role: 'member' })])
    expect(await listTasks(db, member.id, workspace.id, { limit: 50 })).toHaveLength(1)
    expect((await listActivity(db, member.id, workspace.id, { limit: 50 })).some(entry => entry.entityId === task.id)).toBe(true)
    await addComment(db, member.id, workspace.id, task.id, 'Hi')
  })

  it('lets a project role restrict or raise the workspace role', async () => {
    const owner = await createTestUser(db)
    const workspace = await createTestWorkspace(db, owner.id)
    const project = await createProject(db, owner.id, workspace.id, { key: 'PUB', name: 'Public', description: '' })
    const member = await addTestMember(db, workspace.id, 'member')
    const viewer = await addTestMember(db, workspace.id, 'viewer')

    await setProjectMember(db, owner.id, workspace.id, project.id, member.id, 'viewer')
    await expect(createTask(db, member.id, workspace.id, { ...base, projectId: project.id, title: 'No' })).rejects.toMatchObject({ status: 403 })
    expect((await listProjects(db, member.id, workspace.id))[0]!.role).toBe('viewer')

    await setProjectMember(db, owner.id, workspace.id, project.id, viewer.id, 'admin')
    await createTask(db, viewer.id, workspace.id, { ...base, projectId: project.id, title: 'Yes' })
    await updateProject(db, viewer.id, workspace.id, project.id, { description: 'Run by a project admin' })
    await setProjectMember(db, viewer.id, workspace.id, project.id, member.id, 'member')
    await expect(updateProject(db, member.id, workspace.id, project.id, { name: 'Mine' })).rejects.toMatchObject({ status: 403 })

    expect((await listProjectMembers(db, member.id, workspace.id, project.id)).map(row => [row.userId, row.role])).toEqual(expect.arrayContaining([[member.id, 'member'], [viewer.id, 'admin']]))
    await removeProjectMember(db, owner.id, workspace.id, project.id, viewer.id)
    await expect(createTask(db, viewer.id, workspace.id, { ...base, projectId: project.id, title: 'No more' })).rejects.toMatchObject({ status: 403 })
  })

  it('gives project roles only to workspace members and viewers, and drops them with the membership', async () => {
    const { owner, workspace, project } = await setup()
    const admin = await addTestMember(db, workspace.id, 'admin')
    const guest = await addTestMember(db, workspace.id, 'guest')
    const member = await addTestMember(db, workspace.id, 'member')
    const outsider = await createTestUser(db)

    await expect(setProjectMember(db, owner.id, workspace.id, project.id, admin.id, 'viewer')).rejects.toMatchObject({ status: 400 })
    await expect(setProjectMember(db, owner.id, workspace.id, project.id, guest.id, 'member')).rejects.toMatchObject({ status: 400 })
    await expect(setProjectMember(db, owner.id, workspace.id, project.id, outsider.id, 'member')).rejects.toMatchObject({ status: 404 })

    await setProjectMember(db, owner.id, workspace.id, project.id, member.id, 'member')
    await updateMemberRole(db, owner.id, workspace.id, member.id, 'admin')
    await updateMemberRole(db, owner.id, workspace.id, member.id, 'member')
    expect(await listProjects(db, member.id, workspace.id)).toEqual([])

    await setProjectMember(db, owner.id, workspace.id, project.id, member.id, 'member')
    await removeMember(db, owner.id, workspace.id, member.id)
    expect(await listProjectMembers(db, owner.id, workspace.id, project.id)).toEqual([])
  })
})
