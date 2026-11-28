import { describe, expect, it } from 'vitest'
import { addTestMember, createTestUser, createTestWorkspace, useTestDb } from '../../test/db'
import { listComments } from './comments'
import { createProject, setProjectMember, updateProject } from './projects'
import { findSimilarTasks } from './search'
import { listTaskRelations, markDuplicate, relateTasks, unrelateTasks } from './task-relations'
import { createTask, getTask } from './tasks'

const db = useTestDb()

async function setup() {
  const owner = await createTestUser(db)
  const workspace = await createTestWorkspace(db, owner.id)
  const project = await createProject(db, owner.id, workspace.id, { key: 'REL', name: 'Relations', description: '' })
  const other = await createProject(db, owner.id, workspace.id, { key: 'OTH', name: 'Other', description: '' })
  const add = (title: string, projectId = project.id) => createTask(db, owner.id, workspace.id, {
    projectId, parentId: null, title, description: '', status: 'todo', priority: 'none', assigneeId: null, dueDate: null, recurrence: null, labelIds: [], milestoneId: null, cycleId: null, releaseIds: []
  })
  return { owner, workspace, project, other, add }
}

describe('task relations', () => {
  it('relates two tasks of different projects, both ways, once', async () => {
    const { owner, workspace, other, add } = await setup()
    const a = await add('Login page')
    const b = await add('Login API', other.id)

    await relateTasks(db, owner.id, workspace.id, a.id, b.id)
    await relateTasks(db, owner.id, workspace.id, b.id, a.id)

    expect((await listTaskRelations(db, owner.id, workspace.id, a.id)).related).toEqual([{ id: b.id, ref: 'OTH-1', title: 'Login API', status: 'todo' }])
    expect((await listTaskRelations(db, owner.id, workspace.id, b.id)).related.map(t => t.ref)).toEqual(['REL-1'])

    await unrelateTasks(db, owner.id, workspace.id, b.id, a.id)
    expect((await listTaskRelations(db, owner.id, workspace.id, a.id)).related).toEqual([])
    await expect(relateTasks(db, owner.id, workspace.id, a.id, a.id)).rejects.toMatchObject({ status: 400 })
  })

  it('closes a duplicate, comments it and lists it on the original', async () => {
    const { owner, workspace, add } = await setup()
    const original = await add('Crash on save')
    const duplicate = await add('App crashes when saving')
    const third = await add('Saving crashes again')
    await relateTasks(db, owner.id, workspace.id, duplicate.id, original.id)

    const relations = await markDuplicate(db, owner.id, workspace.id, duplicate.id, original.id)
    expect(relations).toMatchObject({ duplicateOf: { ref: original.ref }, related: [] })
    expect((await getTask(db, owner.id, workspace.id, duplicate.id)).status).toBe('canceled')
    expect((await listComments(db, owner.id, workspace.id, duplicate.id)).map(c => c.body)).toEqual([`Duplicate of ${original.ref}.`])
    expect((await listTaskRelations(db, owner.id, workspace.id, original.id)).duplicates.map(t => t.ref)).toEqual([duplicate.ref])

    await expect(markDuplicate(db, owner.id, workspace.id, third.id, duplicate.id)).rejects.toMatchObject({ status: 400 })
  })

  it('keeps to what the actor sees and may edit, within the workspace', async () => {
    const { owner, workspace, project, other, add } = await setup()
    const viewer = await addTestMember(db, workspace.id, 'member')
    await setProjectMember(db, owner.id, workspace.id, project.id, viewer.id, 'viewer')
    await updateProject(db, owner.id, workspace.id, other.id, { isPrivate: true })
    const a = await add('Visible')
    const hidden = await add('Hidden', other.id)
    await relateTasks(db, owner.id, workspace.id, a.id, hidden.id)

    expect((await listTaskRelations(db, viewer.id, workspace.id, a.id)).related).toEqual([])
    await expect(relateTasks(db, viewer.id, workspace.id, a.id, (await add('Another')).id)).rejects.toMatchObject({ status: 403 })

    const stranger = await createTestUser(db)
    const elsewhere = await createTestWorkspace(db, stranger.id)
    await expect(relateTasks(db, stranger.id, elsewhere.id, a.id, hidden.id)).rejects.toMatchObject({ status: 404 })
  })

  it('suggests possible duplicates from the words of a title', async () => {
    const { owner, workspace, add } = await setup()
    await add('Export tasks to Excel')
    await add('Dark mode')

    expect((await findSimilarTasks(db, owner.id, workspace.id, 'Excel export broken')).map(t => t.title)).toEqual(['Export tasks to Excel'])
    expect(await findSimilarTasks(db, owner.id, workspace.id, 'a b')).toEqual([])
  })
})
