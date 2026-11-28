import { describe, expect, it } from 'vitest'
import type { CreateTaskInput } from '#shared/schemas/tasks'
import { addTestMember, createTestUser, createTestWorkspace, useTestDb } from '../../test/db'
import { createEpic, deleteEpic, getEpic, listEpics, updateEpic } from './epics'
import { createProject, setProjectMember, updateProject } from './projects'
import { createTask, getTask, updateTask } from './tasks'

const db = useTestDb()

const base: Omit<CreateTaskInput, 'projectId' | 'title'> = { parentId: null, description: '', status: 'todo', priority: 'none', assigneeId: null, dueDate: null, recurrence: null, labelIds: [], milestoneId: null, cycleId: null, releaseIds: [] }

async function setup() {
  const owner = await createTestUser(db)
  const workspace = await createTestWorkspace(db, owner.id)
  const web = await createProject(db, owner.id, workspace.id, { key: 'WEB', name: 'Web', description: '' })
  const api = await createProject(db, owner.id, workspace.id, { key: 'API', name: 'API', description: '' })
  return { owner, workspace, web, api }
}

describe('epics', () => {
  it('nests epics and computes progress from the tasks of the whole subtree, across projects', async () => {
    const { owner, workspace, web, api } = await setup()
    const goal = await createEpic(db, owner.id, workspace.id, { title: 'Launch', description: '', status: 'planned', parentId: null })
    const program = await createEpic(db, owner.id, workspace.id, { title: 'Checkout', description: '', status: 'in_progress', parentId: goal.id })

    const page = await createTask(db, owner.id, workspace.id, { ...base, projectId: web.id, title: 'Payment page' })
    const endpoint = await createTask(db, owner.id, workspace.id, { ...base, projectId: api.id, title: 'Payment endpoint' })
    const dropped = await createTask(db, owner.id, workspace.id, { ...base, projectId: api.id, title: 'Dropped' })
    await updateTask(db, owner.id, workspace.id, page.id, { epicId: program.id, status: 'done' })
    await updateTask(db, owner.id, workspace.id, endpoint.id, { epicId: program.id })
    await updateTask(db, owner.id, workspace.id, dropped.id, { epicId: goal.id, status: 'canceled' })

    const list = await listEpics(db, owner.id, workspace.id)
    expect(list.find(epic => epic.id === goal.id)).toMatchObject({ children: 1, progress: { total: 2, done: 1 } })
    expect(list.find(epic => epic.id === program.id)).toMatchObject({ parentId: goal.id, progress: { total: 2, done: 1 } })
    expect((await getEpic(db, owner.id, workspace.id, program.id)).tasks.map(task => task.ref)).toEqual(['API-1', 'WEB-1'])
    expect((await getTask(db, owner.id, workspace.id, page.id)).epicId).toBe(program.id)
  })

  it('refuses a parent loop and an epic from another workspace', async () => {
    const { owner, workspace, web } = await setup()
    const parent = await createEpic(db, owner.id, workspace.id, { title: 'Parent', description: '', status: 'planned', parentId: null })
    const child = await createEpic(db, owner.id, workspace.id, { title: 'Child', description: '', status: 'planned', parentId: parent.id })

    await expect(updateEpic(db, owner.id, workspace.id, parent.id, { parentId: child.id })).rejects.toMatchObject({ status: 400 })
    await expect(updateEpic(db, owner.id, workspace.id, parent.id, { parentId: parent.id })).rejects.toMatchObject({ status: 400 })

    const other = await createTestWorkspace(db, owner.id)
    const foreign = await createEpic(db, owner.id, other.id, { title: 'Elsewhere', description: '', status: 'planned', parentId: null })
    const task = await createTask(db, owner.id, workspace.id, { ...base, projectId: web.id, title: 'Task' })
    await expect(updateTask(db, owner.id, workspace.id, task.id, { epicId: foreign.id })).rejects.toMatchObject({ status: 400 })
    await expect(getEpic(db, owner.id, workspace.id, foreign.id)).rejects.toMatchObject({ status: 404 })
  })

  it('applies roles: viewers read, members write, admins delete, guests see nothing', async () => {
    const { owner, workspace } = await setup()
    const viewer = await addTestMember(db, workspace.id, 'viewer')
    const member = await addTestMember(db, workspace.id, 'member')
    const guest = await addTestMember(db, workspace.id, 'guest')
    const parent = await createEpic(db, member.id, workspace.id, { title: 'Parent', description: '', status: 'planned', parentId: null })
    const child = await createEpic(db, member.id, workspace.id, { title: 'Child', description: '', status: 'planned', parentId: parent.id })

    expect(await listEpics(db, viewer.id, workspace.id)).toHaveLength(2)
    await expect(createEpic(db, viewer.id, workspace.id, { title: 'No', description: '', status: 'planned', parentId: null })).rejects.toMatchObject({ status: 403 })
    await expect(listEpics(db, guest.id, workspace.id)).rejects.toMatchObject({ status: 403 })
    await expect(deleteEpic(db, member.id, workspace.id, parent.id)).rejects.toMatchObject({ status: 403 })

    await deleteEpic(db, owner.id, workspace.id, parent.id)
    expect(await listEpics(db, member.id, workspace.id)).toEqual([expect.objectContaining({ id: child.id, parentId: null })])
  })

  it('counts and lists only the tasks of projects the reader can see', async () => {
    const { owner, workspace, web } = await setup()
    const member = await addTestMember(db, workspace.id, 'member')
    const epic = await createEpic(db, owner.id, workspace.id, { title: 'Secret work', description: '', status: 'planned', parentId: null })
    const task = await createTask(db, owner.id, workspace.id, { ...base, projectId: web.id, title: 'Hidden' })
    await updateTask(db, owner.id, workspace.id, task.id, { epicId: epic.id })
    await updateProject(db, owner.id, workspace.id, web.id, { isPrivate: true })

    expect((await getEpic(db, member.id, workspace.id, epic.id))).toMatchObject({ progress: { total: 0 }, tasks: [] })
    await setProjectMember(db, owner.id, workspace.id, web.id, member.id, 'viewer')
    expect((await getEpic(db, member.id, workspace.id, epic.id)).tasks).toHaveLength(1)
  })
})
