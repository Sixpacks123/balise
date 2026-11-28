import { describe, expect, it } from 'vitest'
import type { CreateTaskInput } from '#shared/schemas/tasks'
import { addTestMember, createTestUser, createTestWorkspace, useTestDb } from '../../test/db'
import { getOverview } from './overview'
import { createProject } from './projects'
import { createTask, updateTask } from './tasks'

const db = useTestDb()

const base: Omit<CreateTaskInput, 'projectId' | 'title'> = { parentId: null, description: '', status: 'todo', priority: 'none', assigneeId: null, dueDate: null, recurrence: null, labelIds: [], milestoneId: null, cycleId: null, releaseIds: [] }

describe('overview', () => {
  it('gathers my tasks across my workspaces only', async () => {
    const me = await createTestUser(db)
    const first = await createTestWorkspace(db, me.id)
    const second = await createTestWorkspace(db, me.id)
    const stranger = await createTestUser(db)
    const foreign = await createTestWorkspace(db, stranger.id)
    const colleague = await addTestMember(db, first.id, 'member')

    const bal = await createProject(db, me.id, first.id, { key: 'BAL', name: 'Balise', description: '' })
    const ops = await createProject(db, me.id, second.id, { key: 'OPS', name: 'Ops', description: '' })
    const other = await createProject(db, stranger.id, foreign.id, { key: 'BAL', name: 'Foreign', description: '' })

    await createTask(db, me.id, first.id, { ...base, projectId: bal.id, title: 'Later', assigneeId: me.id })
    await createTask(db, me.id, second.id, { ...base, projectId: ops.id, title: 'Soon', assigneeId: me.id, dueDate: '2026-12-01' })
    const done = await createTask(db, me.id, first.id, { ...base, projectId: bal.id, title: 'Done', assigneeId: me.id })
    await updateTask(db, me.id, first.id, done.id, { status: 'done' })
    await createTask(db, me.id, first.id, { ...base, projectId: bal.id, title: 'Not mine', assigneeId: colleague.id })
    await createTask(db, stranger.id, foreign.id, { ...base, projectId: other.id, title: 'Foreign', assigneeId: stranger.id })

    const overview = await getOverview(db, me.id)
    expect(overview.openTasks.map(task => task.title)).toEqual(['Soon', 'Later'])
    expect(overview.openTasks[0]).toMatchObject({ ref: 'OPS-1', workspaceId: second.id })
    expect(overview.byStatus).toEqual(expect.arrayContaining([{ status: 'todo', count: 2 }, { status: 'done', count: 1 }]))
    expect(overview.byProject).toEqual(expect.arrayContaining([
      expect.objectContaining({ key: 'BAL', open: 1, done: 1 }),
      expect.objectContaining({ key: 'OPS', open: 1, done: 0 })
    ]))
    expect(overview.completedPerWeek).toHaveLength(8)
    expect(overview.completedPerWeek.at(-1)!.count).toBe(1)
  })
})
