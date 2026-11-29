import { describe, expect, it } from 'vitest'
import type { CreateTaskInput } from '#shared/schemas/tasks'
import { createSavedFilterSchema } from '#shared/schemas/planning'
import { addTestMember, createTestUser, createTestWorkspace, useTestDb } from '../../test/db'
import { addFavorite, listFavorites, listRecents, recordRecent, removeFavorite, reorderFavorites } from './favorites'
import { createSavedFilter, updateSavedFilter } from './planning'
import { createProject, updateProject } from './projects'
import { createTask, deleteTask } from './tasks'

const db = useTestDb()

const base: Omit<CreateTaskInput, 'projectId' | 'title'> = { parentId: null, description: '', status: 'todo', priority: 'none', assigneeId: null, dueDate: null, recurrence: null, labelIds: [], milestoneId: null, cycleId: null, epicId: null, releaseIds: [] }

async function setup() {
  const owner = await createTestUser(db)
  const workspace = await createTestWorkspace(db, owner.id)
  const web = await createProject(db, owner.id, workspace.id, { key: 'WEB', name: 'Web', description: '' })
  const task = await createTask(db, owner.id, workspace.id, { ...base, projectId: web.id, title: 'Login page' })
  return { owner, workspace, web, task }
}

describe('favorites', () => {
  it('stars projects, tasks and saved filters, in the chosen order', async () => {
    const { owner, workspace, web, task } = await setup()
    const filter = await createSavedFilter(db, owner.id, workspace.id, createSavedFilterSchema.parse({ projectId: web.id, name: 'Mine', filter: {} }))
    await addFavorite(db, owner.id, workspace.id, { kind: 'project', itemId: web.id })
    await addFavorite(db, owner.id, workspace.id, { kind: 'task', itemId: task.id })
    await addFavorite(db, owner.id, workspace.id, { kind: 'saved_filter', itemId: filter.id })
    await addFavorite(db, owner.id, workspace.id, { kind: 'task', itemId: task.id })

    const list = await listFavorites(db, owner.id, workspace.id)
    expect(list.map(item => [item.kind, item.title, item.ref])).toEqual([['project', 'Web', null], ['task', 'Login page', 'WEB-1'], ['saved_filter', 'Mine', null]])

    await reorderFavorites(db, owner.id, workspace.id, [list[2]!.id, list[0]!.id])
    expect((await listFavorites(db, owner.id, workspace.id)).map(item => item.title)).toEqual(['Mine', 'Web', 'Login page'])

    await removeFavorite(db, owner.id, workspace.id, list[0]!.id)
    expect((await listFavorites(db, owner.id, workspace.id)).map(item => item.title)).toEqual(['Mine', 'Login page'])
  })

  it('drops deleted or hidden items without leaking their title', async () => {
    const { owner, workspace, web, task } = await setup()
    const member = await addTestMember(db, workspace.id, 'member')
    await addFavorite(db, member.id, workspace.id, { kind: 'project', itemId: web.id })
    await addFavorite(db, member.id, workspace.id, { kind: 'task', itemId: task.id })
    await recordRecent(db, member.id, workspace.id, { kind: 'task', itemId: task.id })

    await updateProject(db, owner.id, workspace.id, web.id, { isPrivate: true })
    expect(await listFavorites(db, member.id, workspace.id)).toEqual([])
    expect(await listRecents(db, member.id, workspace.id)).toEqual([])
    await expect(addFavorite(db, member.id, workspace.id, { kind: 'project', itemId: web.id })).rejects.toMatchObject({ status: 404 })

    await addFavorite(db, owner.id, workspace.id, { kind: 'task', itemId: task.id })
    await deleteTask(db, owner.id, workspace.id, task.id)
    expect(await listFavorites(db, owner.id, workspace.id)).toEqual([])
  })

  it('pins the shared views of others until they stop being shared', async () => {
    const { owner, workspace } = await setup()
    const member = await addTestMember(db, workspace.id, 'member')
    const view = await createSavedFilter(db, owner.id, workspace.id, createSavedFilterSchema.parse({ projectId: null, name: 'Everywhere', scope: 'shared', filter: {} }))
    const personal = await createSavedFilter(db, owner.id, workspace.id, createSavedFilterSchema.parse({ projectId: null, name: 'Owner only', filter: {} }))

    await addFavorite(db, member.id, workspace.id, { kind: 'saved_filter', itemId: view.id })
    await expect(addFavorite(db, member.id, workspace.id, { kind: 'saved_filter', itemId: personal.id })).rejects.toMatchObject({ status: 404 })
    expect(await listFavorites(db, member.id, workspace.id)).toMatchObject([{ kind: 'saved_filter', title: 'Everywhere', projectKey: null }])

    await updateSavedFilter(db, owner.id, workspace.id, view.id, { scope: 'personal' })
    expect(await listFavorites(db, member.id, workspace.id)).toEqual([])
  })

  it('keeps favorites personal and per workspace', async () => {
    const { owner, workspace, web } = await setup()
    const other = await addTestMember(db, workspace.id, 'member')
    const elsewhere = await createTestWorkspace(db, owner.id)
    await addFavorite(db, owner.id, workspace.id, { kind: 'project', itemId: web.id })

    expect(await listFavorites(db, other.id, workspace.id)).toEqual([])
    expect(await listFavorites(db, owner.id, elsewhere.id)).toEqual([])
    const [mine] = await listFavorites(db, owner.id, workspace.id)
    await expect(removeFavorite(db, other.id, workspace.id, mine!.id)).rejects.toMatchObject({ status: 404 })
    await expect(addFavorite(db, owner.id, elsewhere.id, { kind: 'project', itemId: web.id })).rejects.toMatchObject({ status: 404 })
  })
})

describe('recents', () => {
  it('keeps the last ten items opened, most recent first', async () => {
    const { owner, workspace, web } = await setup()
    const created = []
    for (let i = 0; i < 11; i++) {
      created.push(await createTask(db, owner.id, workspace.id, { ...base, projectId: web.id, title: `Task ${i}` }))
    }
    for (const task of created) {
      await recordRecent(db, owner.id, workspace.id, { kind: 'task', itemId: task.id })
    }
    await recordRecent(db, owner.id, workspace.id, { kind: 'project', itemId: web.id })
    await recordRecent(db, owner.id, workspace.id, { kind: 'task', itemId: created[5]!.id })

    const recents = await listRecents(db, owner.id, workspace.id)
    expect(recents).toHaveLength(10)
    expect(recents.slice(0, 3).map(item => item.title)).toEqual(['Task 5', 'Web', 'Task 10'])
    expect(recents.map(item => item.title)).not.toContain('Task 1')
  })
})
