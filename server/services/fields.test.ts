import { describe, expect, it } from 'vitest'
import { createFieldSchema, updateFieldSchema } from '#shared/schemas/fields'
import type { CreateTaskInput } from '#shared/schemas/tasks'
import { addTestMember, createTestUser, createTestWorkspace, useTestDb } from '../../test/db'
import { createField, deleteField, listFields, updateField } from './fields'
import { removeMember } from './members'
import { createProject, listProjects } from './projects'
import { createTask, getTask, listTasks, updateTask } from './tasks'

const db = useTestDb()

const base = { parentId: null, description: '', status: 'todo', priority: 'none', assigneeId: null, dueDate: null, recurrence: null, labelIds: [], milestoneId: null, cycleId: null, releaseIds: [] } satisfies Omit<CreateTaskInput, 'projectId' | 'title'>

async function setup() {
  const owner = await createTestUser(db)
  const workspace = await createTestWorkspace(db, owner.id)
  const project = await createProject(db, owner.id, workspace.id, { key: 'CF', name: 'Fields', description: '' })
  return { owner, workspace, project }
}

describe('custom fields', () => {
  it('stores values checked against the type of each field', async () => {
    const { owner, workspace, project } = await setup()
    const points = await createField(db, owner.id, workspace.id, project.id, createFieldSchema.parse({ name: 'Points', type: 'number' }))
    const link = await createField(db, owner.id, workspace.id, project.id, createFieldSchema.parse({ name: 'Ticket', type: 'url' }))
    const done = await createField(db, owner.id, workspace.id, project.id, createFieldSchema.parse({ name: 'Tested', type: 'checkbox' }))

    const task = await createTask(db, owner.id, workspace.id, { ...base, projectId: project.id, title: 'Task', fields: { [points.id]: 3 } })
    expect(task.fields).toEqual({ [points.id]: 3 })

    const updated = await updateTask(db, owner.id, workspace.id, task.id, { fields: { [link.id]: 'https://support.example.com/42', [done.id]: true, [points.id]: null } })
    expect(updated.fields).toEqual({ [link.id]: 'https://support.example.com/42', [done.id]: true })

    await expect(updateTask(db, owner.id, workspace.id, task.id, { fields: { [points.id]: 'three' } })).rejects.toMatchObject({ status: 400 })
    await expect(updateTask(db, owner.id, workspace.id, task.id, { fields: { [link.id]: 'javascript:alert(1)' } })).rejects.toMatchObject({ status: 400 })
  })

  it('refuses a field of another project and a member without access', async () => {
    const { owner, workspace, project } = await setup()
    const other = await createProject(db, owner.id, workspace.id, { key: 'OT', name: 'Other', description: '' })
    const foreign = await createField(db, owner.id, workspace.id, other.id, createFieldSchema.parse({ name: 'Client', type: 'text' }))
    const reviewer = await createField(db, owner.id, workspace.id, project.id, createFieldSchema.parse({ name: 'Reviewer', type: 'member' }))
    const outsider = await createTestUser(db)
    const task = await createTask(db, owner.id, workspace.id, { ...base, projectId: project.id, title: 'Task' })

    await expect(updateTask(db, owner.id, workspace.id, task.id, { fields: { [foreign.id]: 'Acme' } })).rejects.toMatchObject({ status: 400 })
    await expect(updateTask(db, owner.id, workspace.id, task.id, { fields: { [reviewer.id]: outsider.id } })).rejects.toMatchObject({ status: 400 })
    expect((await updateTask(db, owner.id, workspace.id, task.id, { fields: { [reviewer.id]: owner.id } })).fields).toEqual({ [reviewer.id]: owner.id })
  })

  it('clears a removed option from tasks, and the values of a deleted field', async () => {
    const { owner, workspace, project } = await setup()
    const env = await createField(db, owner.id, workspace.id, project.id, createFieldSchema.parse({ name: 'Env', type: 'multi_select', options: [{ id: 'prod', label: 'Prod' }, { id: 'dev', label: 'Dev' }] }))
    const size = await createField(db, owner.id, workspace.id, project.id, createFieldSchema.parse({ name: 'Size', type: 'select', options: [{ id: 's', label: 'S' }] }))
    const task = await createTask(db, owner.id, workspace.id, { ...base, projectId: project.id, title: 'Task', fields: { [env.id]: ['prod', 'dev'], [size.id]: 's' } })
    await expect(updateTask(db, owner.id, workspace.id, task.id, { fields: { [size.id]: 'xl' } })).rejects.toMatchObject({ status: 400 })

    await updateField(db, owner.id, workspace.id, project.id, env.id, { options: [{ id: 'dev', label: 'Dev', color: 'info' }] })
    await updateField(db, owner.id, workspace.id, project.id, size.id, { options: [] })
    expect((await getTask(db, owner.id, workspace.id, task.id)).fields).toEqual({ [env.id]: ['dev'] })

    await deleteField(db, owner.id, workspace.id, project.id, env.id)
    expect((await getTask(db, owner.id, workspace.id, task.id)).fields).toEqual({})
    expect((await listProjects(db, owner.id, workspace.id))[0]!.customFields.map(field => field.name)).toEqual(['Size'])
  })

  it('lets only project admins define fields, with unique names, and hides other workspaces', async () => {
    const { owner, workspace, project } = await setup()
    const member = await addTestMember(db, workspace.id, 'member')
    const other = await createTestWorkspace(db, owner.id)
    const field = await createField(db, owner.id, workspace.id, project.id, createFieldSchema.parse({ name: 'Client', type: 'text' }))

    await expect(createField(db, owner.id, workspace.id, project.id, createFieldSchema.parse({ name: 'client', type: 'text' }))).rejects.toMatchObject({ status: 409 })
    await expect(createField(db, owner.id, workspace.id, project.id, createFieldSchema.parse({ name: 'Bad', type: 'text', options: [{ id: 'a', label: 'A' }] }))).rejects.toMatchObject({ status: 400 })
    await expect(createField(db, member.id, workspace.id, project.id, createFieldSchema.parse({ name: 'Mine', type: 'text' }))).rejects.toMatchObject({ status: 403 })
    await expect(deleteField(db, owner.id, other.id, project.id, field.id)).rejects.toMatchObject({ status: 404 })
    expect(await listFields(db, member.id, workspace.id, project.id)).toHaveLength(1)

    const task = await createTask(db, member.id, workspace.id, { ...base, projectId: project.id, title: 'By a member', fields: { [field.id]: 'Acme' } })
    expect(task.fields).toEqual({ [field.id]: 'Acme' })
  })

  it('copies the values to the next occurrence of a recurring task', async () => {
    const { owner, workspace, project } = await setup()
    const client = await createField(db, owner.id, workspace.id, project.id, createFieldSchema.parse({ name: 'Client', type: 'text' }))
    const reviewer = await createField(db, owner.id, workspace.id, project.id, createFieldSchema.parse({ name: 'Reviewer', type: 'member' }))
    const member = await addTestMember(db, workspace.id, 'member')
    const task = await createTask(db, owner.id, workspace.id, { ...base, projectId: project.id, title: 'Monthly report', dueDate: '2026-12-01', recurrence: 'monthly', fields: { [client.id]: 'Acme', [reviewer.id]: member.id } })
    await removeMember(db, owner.id, workspace.id, member.id)

    await updateTask(db, owner.id, workspace.id, task.id, { status: 'done' })

    const next = (await listTasks(db, owner.id, workspace.id, { projectId: project.id, limit: 10 })).find(item => item.id !== task.id)
    expect(next).toMatchObject({ status: 'todo' })
    expect(next!.fields).toEqual({ [client.id]: 'Acme' })
  })

  it('refuses an update with nothing to change', () => {
    expect(updateFieldSchema.safeParse({}).success).toBe(false)
    expect(updateFieldSchema.safeParse({ name: 'Client' }).success).toBe(true)
  })
})
