import { describe, expect, it } from 'vitest'
import { addTestMember, createTestUser, createTestWorkspace, useTestDb } from '../../test/db'
import { createProject } from './projects'
import { listTasks } from './tasks'
import { convertTodo, createTodo, deleteTodo, listTodos, updateTodo } from './todos'

const db = useTestDb()

async function setup() {
  const owner = await createTestUser(db)
  const workspace = await createTestWorkspace(db, owner.id)
  return { owner, workspace }
}

describe('personal to-dos', () => {
  it('lists open to-dos by due date, then done ones apart', async () => {
    const { owner, workspace } = await setup()
    await createTodo(db, owner.id, workspace.id, { title: 'No date', notes: '', dueDate: null })
    await createTodo(db, owner.id, workspace.id, { title: 'Later', notes: '', dueDate: '2026-12-10' })
    const soon = await createTodo(db, owner.id, workspace.id, { title: 'Soon', notes: '', dueDate: '2026-12-01' })

    expect((await listTodos(db, owner.id, workspace.id, { done: false })).map(t => t.title)).toEqual(['Soon', 'Later', 'No date'])

    await updateTodo(db, owner.id, workspace.id, soon.id, { done: true })
    expect((await listTodos(db, owner.id, workspace.id, { done: false })).map(t => t.title)).toEqual(['Later', 'No date'])
    expect(await listTodos(db, owner.id, workspace.id, { done: true })).toMatchObject([{ title: 'Soon', doneAt: expect.any(Date) }])

    await updateTodo(db, owner.id, workspace.id, soon.id, { done: false, title: 'Soon again' })
    expect(await listTodos(db, owner.id, workspace.id, { done: true })).toEqual([])
  })

  it('keeps to-dos private, even from admins', async () => {
    const { owner, workspace } = await setup()
    const viewer = await addTestMember(db, workspace.id, 'viewer')
    const todo = await createTodo(db, viewer.id, workspace.id, { title: 'Mine', notes: '', dueDate: null })

    expect(await listTodos(db, owner.id, workspace.id, { done: false })).toEqual([])
    await expect(updateTodo(db, owner.id, workspace.id, todo.id, { done: true })).rejects.toMatchObject({ status: 404 })
    await expect(deleteTodo(db, owner.id, workspace.id, todo.id)).rejects.toMatchObject({ status: 404 })

    const other = await createTestWorkspace(db, viewer.id)
    expect(await listTodos(db, viewer.id, other.id, { done: false })).toEqual([])

    await deleteTodo(db, viewer.id, workspace.id, todo.id)
    expect(await listTodos(db, viewer.id, workspace.id, { done: false })).toEqual([])
  })

  it('turns a to-do into a task assigned to its owner', async () => {
    const { owner, workspace } = await setup()
    const project = await createProject(db, owner.id, workspace.id, { key: 'BAL', name: 'Balise', description: '' })
    const todo = await createTodo(db, owner.id, workspace.id, { title: 'Fix the login page', notes: 'Seen on Safari', dueDate: '2026-12-01' })

    const task = await convertTodo(db, owner.id, workspace.id, todo.id, { projectId: project.id, status: 'todo', priority: 'high' })
    expect(task).toMatchObject({ ref: 'BAL-1', title: 'Fix the login page', description: 'Seen on Safari', dueDate: '2026-12-01', priority: 'high', assigneeId: owner.id })
    expect(await listTodos(db, owner.id, workspace.id, { done: false })).toEqual([])
    expect(await listTasks(db, owner.id, workspace.id, { limit: 10 })).toHaveLength(1)
  })

  it('needs the member role to turn a to-do into a task, and keeps it otherwise', async () => {
    const { owner, workspace } = await setup()
    const project = await createProject(db, owner.id, workspace.id, { key: 'BAL', name: 'Balise', description: '' })
    const viewer = await addTestMember(db, workspace.id, 'viewer')
    const todo = await createTodo(db, viewer.id, workspace.id, { title: 'Idea', notes: '', dueDate: null })

    await expect(convertTodo(db, viewer.id, workspace.id, todo.id, { projectId: project.id, status: 'todo', priority: 'none' })).rejects.toMatchObject({ status: 403 })
    expect(await listTodos(db, viewer.id, workspace.id, { done: false })).toHaveLength(1)
  })
})
