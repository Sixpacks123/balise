import { describe, expect, it } from 'vitest'
import type { CreateEpicInput } from '#shared/schemas/epics'
import type { CreateTaskInput } from '#shared/schemas/tasks'
import { addTestMember, createTestUser, createTestWorkspace, useTestDb } from '../../test/db'
import { createEpic, deleteEpic, getEpic, listEpics, updateEpic } from './epics'
import { createLabel } from './labels'
import { setGuestProjects } from './members'
import { createProject, updateProject } from './projects'
import { createTask, getTask, updateTask } from './tasks'

const db = useTestDb()

const base: Omit<CreateTaskInput, 'projectId' | 'title'> = { parentId: null, description: '', status: 'todo', priority: 'none', assigneeId: null, dueDate: null, recurrence: null, labelIds: [], milestoneId: null, cycleId: null, releaseIds: [] }

const epic = { description: '', status: 'planned', parentId: null, labelIds: [] } satisfies Partial<CreateEpicInput>

async function setup() {
  const owner = await createTestUser(db)
  const workspace = await createTestWorkspace(db, owner.id)
  const web = await createProject(db, owner.id, workspace.id, { key: 'WEB', name: 'Web', description: '' })
  const api = await createProject(db, owner.id, workspace.id, { key: 'API', name: 'API', description: '' })
  return { owner, workspace, web, api }
}

describe('epics', () => {
  it('nests epics of a project and computes progress from the tasks of the whole subtree', async () => {
    const { owner, workspace, web, api } = await setup()
    const goal = await createEpic(db, owner.id, workspace.id, { ...epic, projectId: web.id, title: 'Launch' })
    const program = await createEpic(db, owner.id, workspace.id, { ...epic, projectId: web.id, title: 'Checkout', status: 'in_progress', parentId: goal.id })
    await createEpic(db, owner.id, workspace.id, { ...epic, projectId: api.id, title: 'Other project' })

    const page = await createTask(db, owner.id, workspace.id, { ...base, projectId: web.id, title: 'Payment page' })
    const form = await createTask(db, owner.id, workspace.id, { ...base, projectId: web.id, title: 'Payment form' })
    const dropped = await createTask(db, owner.id, workspace.id, { ...base, projectId: web.id, title: 'Dropped' })
    await updateTask(db, owner.id, workspace.id, page.id, { epicId: program.id, status: 'done' })
    await updateTask(db, owner.id, workspace.id, form.id, { epicId: program.id })
    await updateTask(db, owner.id, workspace.id, dropped.id, { epicId: goal.id, status: 'canceled' })

    const list = await listEpics(db, owner.id, workspace.id, web.id)
    expect(list).toHaveLength(2)
    expect(list.find(item => item.id === goal.id)).toMatchObject({ projectId: web.id, children: 1, progress: { total: 2, done: 1 } })
    expect(list.find(item => item.id === program.id)).toMatchObject({ parentId: goal.id, progress: { total: 2, done: 1 } })
    expect((await getEpic(db, owner.id, workspace.id, program.id)).tasks.map(task => task.ref)).toEqual(['WEB-1', 'WEB-2'])
    expect((await getTask(db, owner.id, workspace.id, page.id)).epicId).toBe(program.id)
  })

  it('keeps tasks and sub-epics in the project of the epic', async () => {
    const { owner, workspace, web, api } = await setup()
    const webEpic = await createEpic(db, owner.id, workspace.id, { ...epic, projectId: web.id, title: 'Web' })
    const apiEpic = await createEpic(db, owner.id, workspace.id, { ...epic, projectId: api.id, title: 'API' })
    const task = await createTask(db, owner.id, workspace.id, { ...base, projectId: web.id, title: 'Task' })

    await expect(updateTask(db, owner.id, workspace.id, task.id, { epicId: apiEpic.id })).rejects.toMatchObject({ status: 400 })
    await expect(createTask(db, owner.id, workspace.id, { ...base, projectId: api.id, title: 'Other', epicId: webEpic.id })).rejects.toMatchObject({ status: 400 })
    await expect(updateEpic(db, owner.id, workspace.id, apiEpic.id, { parentId: webEpic.id })).rejects.toMatchObject({ status: 400 })
    await expect(createEpic(db, owner.id, workspace.id, { ...epic, projectId: api.id, title: 'Child', parentId: webEpic.id })).rejects.toMatchObject({ status: 400 })
  })

  it('refuses a parent loop and an epic from another workspace', async () => {
    const { owner, workspace, web } = await setup()
    const parent = await createEpic(db, owner.id, workspace.id, { ...epic, projectId: web.id, title: 'Parent' })
    const child = await createEpic(db, owner.id, workspace.id, { ...epic, projectId: web.id, title: 'Child', parentId: parent.id })

    await expect(updateEpic(db, owner.id, workspace.id, parent.id, { parentId: child.id })).rejects.toMatchObject({ status: 400 })
    await expect(updateEpic(db, owner.id, workspace.id, parent.id, { parentId: parent.id })).rejects.toMatchObject({ status: 400 })

    const other = await createTestWorkspace(db, owner.id)
    const elsewhere = await createProject(db, owner.id, other.id, { key: 'OUT', name: 'Out', description: '' })
    const foreign = await createEpic(db, owner.id, other.id, { ...epic, projectId: elsewhere.id, title: 'Elsewhere' })
    const task = await createTask(db, owner.id, workspace.id, { ...base, projectId: web.id, title: 'Task' })
    await expect(updateTask(db, owner.id, workspace.id, task.id, { epicId: foreign.id })).rejects.toMatchObject({ status: 400 })
    await expect(getEpic(db, owner.id, workspace.id, foreign.id)).rejects.toMatchObject({ status: 404 })
    await expect(createEpic(db, owner.id, workspace.id, { ...epic, projectId: elsewhere.id, title: 'No' })).rejects.toMatchObject({ status: 404 })
  })

  it('applies project roles: viewers read, members write, admins delete', async () => {
    const { owner, workspace, web } = await setup()
    const viewer = await addTestMember(db, workspace.id, 'viewer')
    const member = await addTestMember(db, workspace.id, 'member')
    const parent = await createEpic(db, member.id, workspace.id, { ...epic, projectId: web.id, title: 'Parent' })
    const child = await createEpic(db, member.id, workspace.id, { ...epic, projectId: web.id, title: 'Child', parentId: parent.id })

    expect(await listEpics(db, viewer.id, workspace.id, web.id)).toHaveLength(2)
    await expect(createEpic(db, viewer.id, workspace.id, { ...epic, projectId: web.id, title: 'No' })).rejects.toMatchObject({ status: 403 })
    await expect(updateEpic(db, viewer.id, workspace.id, parent.id, { title: 'No' })).rejects.toMatchObject({ status: 403 })
    await expect(deleteEpic(db, member.id, workspace.id, parent.id)).rejects.toMatchObject({ status: 403 })

    await deleteEpic(db, owner.id, workspace.id, parent.id)
    expect(await listEpics(db, member.id, workspace.id, web.id)).toEqual([expect.objectContaining({ id: child.id, parentId: null })])
  })

  it('shows the epics of a private project to its members only, guests included', async () => {
    const { owner, workspace, web } = await setup()
    const member = await addTestMember(db, workspace.id, 'member')
    const guest = await addTestMember(db, workspace.id, 'guest')
    const secret = await createEpic(db, owner.id, workspace.id, { ...epic, projectId: web.id, title: 'Secret work' })
    await updateProject(db, owner.id, workspace.id, web.id, { isPrivate: true })

    expect(await listEpics(db, member.id, workspace.id)).toEqual([])
    await expect(getEpic(db, member.id, workspace.id, secret.id)).rejects.toMatchObject({ status: 404 })
    await expect(updateEpic(db, member.id, workspace.id, secret.id, { title: 'No' })).rejects.toMatchObject({ status: 404 })

    await setGuestProjects(db, owner.id, workspace.id, guest.id, [web.id])
    expect((await listEpics(db, guest.id, workspace.id)).map(item => item.title)).toEqual(['Secret work'])
  })

  it('labels epics with workspace labels only', async () => {
    const { owner, workspace, web } = await setup()
    const other = await createTestWorkspace(db, owner.id)
    const front = await createLabel(db, owner.id, workspace.id, { name: 'front', color: 'success' })
    const back = await createLabel(db, owner.id, workspace.id, { name: 'back', color: 'info' })
    const foreign = await createLabel(db, owner.id, other.id, { name: 'front', color: 'success' })

    const redesign = await createEpic(db, owner.id, workspace.id, { ...epic, projectId: web.id, title: 'Redesign', labelIds: [front.id, front.id] })
    expect(redesign.labelIds).toEqual([front.id])
    await updateEpic(db, owner.id, workspace.id, redesign.id, { labelIds: [back.id] })
    expect((await getEpic(db, owner.id, workspace.id, redesign.id)).labelIds).toEqual([back.id])
    await updateEpic(db, owner.id, workspace.id, redesign.id, { title: 'Redesign v2' })
    expect((await getEpic(db, owner.id, workspace.id, redesign.id)).labelIds).toEqual([back.id])

    await expect(updateEpic(db, owner.id, workspace.id, redesign.id, { labelIds: [foreign.id] })).rejects.toMatchObject({ status: 400 })
  })
})
