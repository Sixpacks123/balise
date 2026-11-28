import { describe, expect, it } from 'vitest'
import { v1CreateTaskSchema, v1TaskQuerySchema } from '#shared/schemas/v1'
import { addTestMember, createTestUser, createTestWorkspace, useTestDb } from '../../test/db'
import { addComment, createLabel, createProject, createTask, getTask, listTasks, me, updateTask, type ApiAuth } from './operations'

const db = useTestDb()

async function setup() {
  const owner = await createTestUser(db)
  const workspace = await createTestWorkspace(db, owner.id)
  const auth: ApiAuth = { userId: owner.id, workspaceId: workspace.id, role: 'owner', scopes: ['read', 'write'] }
  await createProject(db, auth, { key: 'BAL', name: 'Balise', description: '' })
  await createLabel(db, auth, { name: 'bug', color: 'error' })
  return { owner, workspace, auth }
}

describe('api v1', () => {
  it('creates and reads tasks with references, emails and label names', async () => {
    const { owner, auth } = await setup()

    const created = await createTask(db, auth, v1CreateTaskSchema.parse({ project: 'bal', title: 'Fix login', assignee: 'me', labels: ['Bug'], due: '2026-12-24' }))
    expect(created).toEqual({
      ref: 'BAL-1',
      title: 'Fix login',
      status: 'todo',
      priority: 'none',
      assignee: owner.email,
      due: '2026-12-24',
      labels: ['bug'],
      updated: expect.any(String),
      description: '',
      comments: [],
      gitlab: []
    })

    await updateTask(db, auth, 'BAL-1', { status: 'done', assignee: null })
    await addComment(db, auth, 'BAL-1', 'Done in !42')
    const task = await getTask(db, auth, 'bal-1')
    expect(task).toMatchObject({ status: 'done', assignee: null, labels: ['bug'], comments: [{ body: 'Done in !42', author: 'Test' }] })

    expect(await listTasks(db, auth, v1TaskQuerySchema.parse({ status: 'todo,in_progress' }))).toEqual([])
    expect((await listTasks(db, auth, v1TaskQuerySchema.parse({ project: 'BAL', label: 'bug' }))).map(t => t.ref)).toEqual(['BAL-1'])
  })

  it('explains unknown members and labels', async () => {
    const { auth } = await setup()

    await expect(createTask(db, auth, v1CreateTaskSchema.parse({ project: 'BAL', title: 'x', assignee: 'nobody@test.local' }))).rejects.toMatchObject({ status: 400, message: expect.stringContaining('Members:') })
    await expect(createTask(db, auth, v1CreateTaskSchema.parse({ project: 'BAL', title: 'x', labels: ['nope'] }))).rejects.toMatchObject({ status: 400, message: expect.stringContaining('Labels: bug') })
  })

  it('applies the role of the token owner', async () => {
    const { workspace } = await setup()
    const viewer = await addTestMember(db, workspace.id, 'viewer')
    const auth: ApiAuth = { userId: viewer.id, workspaceId: workspace.id, role: 'viewer', scopes: ['read', 'write'] }

    expect(await me(db, auth)).toEqual({ workspace: 'Test', user: viewer.email, role: 'viewer', scopes: ['read', 'write'] })
    await expect(createTask(db, auth, v1CreateTaskSchema.parse({ project: 'BAL', title: 'x' }))).rejects.toMatchObject({ status: 403 })
  })
})
