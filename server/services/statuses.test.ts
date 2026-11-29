import { describe, expect, it } from 'vitest'
import type { CreateTaskInput } from '#shared/schemas/tasks'
import { addTestMember, createTestUser, createTestWorkspace, useTestDb } from '../../test/db'
import { listActivity } from './activity'
import { createProject, listProjects } from './projects'
import { createStatus, deleteStatus, listStatuses, updateStatus } from './statuses'
import { createTask, getTask, listTasks, updateTask, updateTasks } from './tasks'

const db = useTestDb()

const base = { parentId: null, description: '', status: 'todo', priority: 'none', assigneeId: null, dueDate: null, recurrence: null, labelIds: [], milestoneId: null, cycleId: null, releaseIds: [] } satisfies Omit<CreateTaskInput, 'projectId' | 'title'>

async function setup() {
  const owner = await createTestUser(db)
  const workspace = await createTestWorkspace(db, owner.id)
  const project = await createProject(db, owner.id, workspace.id, { key: 'ST', name: 'Statuses', description: '' })
  return { owner, workspace, project }
}

describe('project statuses', () => {
  it('gives a new project one status per category, listed with the project', async () => {
    const { owner, workspace, project } = await setup()

    const statuses = await listStatuses(db, owner.id, workspace.id, project.id)
    expect(statuses.map(status => [status.category, status.name])).toEqual([
      ['backlog', null], ['todo', null], ['in_progress', null], ['in_review', null], ['done', null], ['canceled', null]
    ])
    const [listed] = await listProjects(db, owner.id, workspace.id)
    expect(listed!.statuses.map(status => status.id)).toEqual(statuses.map(status => status.id))
  })

  it('puts a task in the first status of its category, or in the one given', async () => {
    const { owner, workspace, project } = await setup()
    const qa = await createStatus(db, owner.id, workspace.id, project.id, { name: 'QA', category: 'in_review', color: 'primary' })

    const plain = await createTask(db, owner.id, workspace.id, { ...base, projectId: project.id, title: 'Plain' })
    expect(plain).toMatchObject({ status: 'todo', statusName: null, statusColor: 'info' })

    const moved = await updateTask(db, owner.id, workspace.id, plain.id, { statusId: qa.id })
    expect(moved).toMatchObject({ status: 'in_review', statusId: qa.id, statusName: 'QA', statusColor: 'primary' })

    const same = await updateTask(db, owner.id, workspace.id, plain.id, { status: 'in_review' })
    expect(same.statusId).toBe(qa.id)

    const entries = await listActivity(db, owner.id, workspace.id, { taskId: plain.id, limit: 5 })
    expect(entries.filter(entry => entry.data.status).map(entry => entry.data)).toEqual([expect.objectContaining({ status: 'in_review', statusName: 'QA' })])
    expect((await listTasks(db, owner.id, workspace.id, { statusId: [qa.id], limit: 10 })).map(task => task.id)).toEqual([plain.id])
  })

  it('refuses a status of another project', async () => {
    const { owner, workspace, project } = await setup()
    const other = await createProject(db, owner.id, workspace.id, { key: 'OT', name: 'Other', description: '' })
    const [foreign] = await listStatuses(db, owner.id, workspace.id, other.id)
    const task = await createTask(db, owner.id, workspace.id, { ...base, projectId: project.id, title: 'Task' })

    await expect(updateTask(db, owner.id, workspace.id, task.id, { statusId: foreign!.id })).rejects.toMatchObject({ status: 400 })
    const second = await createTask(db, owner.id, workspace.id, { ...base, projectId: other.id, title: 'Second' })
    await expect(updateTasks(db, owner.id, workspace.id, { taskIds: [task.id, second.id], statusId: foreign!.id, addLabelIds: [], removeLabelIds: [] })).rejects.toMatchObject({ status: 400 })
  })

  it('falls back to a nearby category when the project has none of the one asked for', async () => {
    const { owner, workspace, project } = await setup()
    const statuses = await listStatuses(db, owner.id, workspace.id, project.id)
    const todo = statuses.find(status => status.category === 'todo')!
    for (const status of statuses.filter(status => status.category === 'backlog' || status.category === 'in_progress')) {
      await deleteStatus(db, owner.id, workspace.id, project.id, status.id)
    }

    const task = await createTask(db, owner.id, workspace.id, { ...base, projectId: project.id, title: 'Backlog', status: 'backlog' })
    expect(task).toMatchObject({ status: 'todo', statusId: todo.id })
  })

  it('moves tasks with a category change, and to the replacement of a deleted status', async () => {
    const { owner, workspace, project } = await setup()
    const qa = await createStatus(db, owner.id, workspace.id, project.id, { name: 'QA', category: 'in_review' })
    const task = await createTask(db, owner.id, workspace.id, { ...base, projectId: project.id, title: 'Task', statusId: qa.id })

    await updateStatus(db, owner.id, workspace.id, project.id, qa.id, { category: 'done', name: 'Shipped' })
    expect(await getTask(db, owner.id, workspace.id, task.id)).toMatchObject({ status: 'done', statusName: 'Shipped' })

    await expect(deleteStatus(db, owner.id, workspace.id, project.id, qa.id)).rejects.toMatchObject({ status: 400 })
    const todo = (await listStatuses(db, owner.id, workspace.id, project.id)).find(status => status.category === 'todo')!
    await deleteStatus(db, owner.id, workspace.id, project.id, qa.id, todo.id)
    expect(await getTask(db, owner.id, workspace.id, task.id)).toMatchObject({ status: 'todo', statusId: todo.id })
  })

  it('treats tasks moved with their status as changed: logged, and the next occurrence of a recurring one', async () => {
    const { owner, workspace, project } = await setup()
    const qa = await createStatus(db, owner.id, workspace.id, project.id, { name: 'QA', category: 'in_review' })
    const task = await createTask(db, owner.id, workspace.id, { ...base, projectId: project.id, title: 'Weekly check', statusId: qa.id, dueDate: '2026-12-07', recurrence: 'weekly' })

    await updateStatus(db, owner.id, workspace.id, project.id, qa.id, { category: 'done', name: 'Shipped' })

    const all = await listTasks(db, owner.id, workspace.id, { projectId: project.id, limit: 10 })
    expect(all.find(item => item.id !== task.id)).toMatchObject({ title: 'Weekly check', status: 'todo', dueDate: '2026-12-14', recurrence: 'weekly' })
    const activity = await listActivity(db, owner.id, workspace.id, { taskId: task.id, limit: 10 })
    expect(activity.find(entry => entry.action === 'updated')).toMatchObject({ data: { status: 'done', statusName: 'Shipped' } })
  })

  it('keeps one todo and one done status, and unique names', async () => {
    const { owner, workspace, project } = await setup()
    const statuses = await listStatuses(db, owner.id, workspace.id, project.id)
    const todo = statuses.find(status => status.category === 'todo')!
    const done = statuses.find(status => status.category === 'done')!

    await expect(deleteStatus(db, owner.id, workspace.id, project.id, todo.id)).rejects.toMatchObject({ status: 409 })
    await expect(updateStatus(db, owner.id, workspace.id, project.id, done.id, { category: 'canceled' })).rejects.toMatchObject({ status: 409 })
    await createStatus(db, owner.id, workspace.id, project.id, { name: 'Ready', category: 'todo' })
    await expect(createStatus(db, owner.id, workspace.id, project.id, { name: 'ready', category: 'todo' })).rejects.toMatchObject({ status: 409 })
    await deleteStatus(db, owner.id, workspace.id, project.id, todo.id)
  })

  it('lets only project admins configure statuses, and hides other workspaces', async () => {
    const { owner, workspace, project } = await setup()
    const member = await addTestMember(db, workspace.id, 'member')
    const other = await createTestWorkspace(db, owner.id)
    const [status] = await listStatuses(db, owner.id, workspace.id, project.id)

    await expect(createStatus(db, member.id, workspace.id, project.id, { name: 'Mine', category: 'todo' })).rejects.toMatchObject({ status: 403 })
    await expect(updateStatus(db, member.id, workspace.id, project.id, status!.id, { name: 'Mine' })).rejects.toMatchObject({ status: 403 })
    await expect(updateStatus(db, owner.id, other.id, project.id, status!.id, { name: 'Moved' })).rejects.toMatchObject({ status: 404 })
    expect(await listStatuses(db, member.id, workspace.id, project.id)).toHaveLength(6)
  })
})
