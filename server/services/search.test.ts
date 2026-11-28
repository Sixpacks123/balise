import { describe, expect, it } from 'vitest'
import type { CreateTaskInput } from '#shared/schemas/tasks'
import { addTestMember, createTestUser, createTestWorkspace, useTestDb } from '../../test/db'
import { setGuestProjects } from './members'
import { createMilestone } from './planning'
import { createProject } from './projects'
import { search } from './search'
import { createTask } from './tasks'

const db = useTestDb()

const base: Omit<CreateTaskInput, 'projectId' | 'title'> = { parentId: null, description: '', status: 'todo', priority: 'none', assigneeId: null, dueDate: null, recurrence: null, labelIds: [], milestoneId: null, cycleId: null, releaseIds: [] }

async function setup() {
  const owner = await createTestUser(db)
  const workspace = await createTestWorkspace(db, owner.id)
  const project = await createProject(db, owner.id, workspace.id, { key: 'BAL', name: 'Balise', description: '' })
  return { owner, workspace, project }
}

describe('search', () => {
  it('finds tasks by word prefixes in the title and the description', async () => {
    const { owner, workspace, project } = await setup()
    await createTask(db, owner.id, workspace.id, { ...base, projectId: project.id, title: 'Fix login redirect' })
    await createTask(db, owner.id, workspace.id, { ...base, projectId: project.id, title: 'Dark mode', description: 'The login page stays white' })
    await createTask(db, owner.id, workspace.id, { ...base, projectId: project.id, title: 'Unrelated' })

    const { tasks } = await search(db, owner.id, workspace.id, { q: 'logi', limit: 8 })
    expect(tasks.map(task => task.title).sort()).toEqual(['Dark mode', 'Fix login redirect'])
    expect((await search(db, owner.id, workspace.id, { q: 'fix redir', limit: 8 })).tasks).toHaveLength(1)
    expect((await search(db, owner.id, workspace.id, { q: '&|!:*', limit: 8 })).tasks).toHaveLength(0)
  })

  it('puts the task matching a reference first', async () => {
    const { owner, workspace, project } = await setup()
    await createTask(db, owner.id, workspace.id, { ...base, projectId: project.id, title: 'One' })
    const second = await createTask(db, owner.id, workspace.id, { ...base, projectId: project.id, title: 'Two' })

    const { tasks } = await search(db, owner.id, workspace.id, { q: 'bal-2', limit: 8 })
    expect(tasks[0]).toMatchObject({ id: second.id, ref: 'BAL-2' })
  })

  it('finds projects, milestones and members', async () => {
    const { owner, workspace, project } = await setup()
    await createMilestone(db, owner.id, workspace.id, { projectId: project.id, name: 'Beta launch', description: '', targetDate: null })

    expect((await search(db, owner.id, workspace.id, { q: 'balis', limit: 8 })).projects).toHaveLength(1)
    expect((await search(db, owner.id, workspace.id, { q: 'beta', limit: 8 })).milestones).toMatchObject([{ name: 'Beta launch', projectKey: 'BAL' }])
    expect((await search(db, owner.id, workspace.id, { q: owner.email.slice(0, 8), limit: 8 })).members).toMatchObject([{ userId: owner.id }])
  })

  it('stays within the workspace and the projects of a guest', async () => {
    const { owner, workspace, project } = await setup()
    const hidden = await createProject(db, owner.id, workspace.id, { key: 'HID', name: 'Hidden', description: '' })
    await createTask(db, owner.id, workspace.id, { ...base, projectId: project.id, title: 'Shared roadmap' })
    await createTask(db, owner.id, workspace.id, { ...base, projectId: hidden.id, title: 'Secret roadmap' })
    const guest = await addTestMember(db, workspace.id, 'guest')
    await setGuestProjects(db, owner.id, workspace.id, guest.id, [project.id])

    const visible = await search(db, guest.id, workspace.id, { q: 'roadmap', limit: 8 })
    expect(visible.tasks.map(task => task.title)).toEqual(['Shared roadmap'])
    expect((await search(db, guest.id, workspace.id, { q: 'hidden', limit: 8 })).projects).toHaveLength(0)

    const outsider = await createTestUser(db)
    await expect(search(db, outsider.id, workspace.id, { q: 'roadmap', limit: 8 })).rejects.toMatchObject({ status: 404 })
  })
})
