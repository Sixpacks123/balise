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

  it('counts my open tasks by due week, overdue first', async () => {
    const me = await createTestUser(db)
    const workspace = await createTestWorkspace(db, me.id)
    const project = await createProject(db, me.id, workspace.id, { key: 'BAL', name: 'Balise', description: '' })
    const task = (title: string, dueDate: string | null) => createTask(db, me.id, workspace.id, { ...base, projectId: project.id, title, assigneeId: me.id, dueDate })

    await task('Late', '2026-11-20')
    await task('Today', '2026-11-26')
    await task('Next week', '2026-12-01')
    await task('Far away', '2027-03-01')
    await task('No date', null)
    const done = await task('Done late', '2026-11-10')
    await updateTask(db, me.id, workspace.id, done.id, { status: 'done' })

    const { workload } = await getOverview(db, me.id, new Date('2026-11-26T12:00:00Z'))
    expect(workload).toHaveLength(7)
    expect(workload[0]).toEqual({ week: null, count: 1 })
    expect(workload[1]).toEqual({ week: '2026-11-23', count: 1 })
    expect(workload[2]).toEqual({ week: '2026-11-30', count: 1 })
    expect(workload.slice(3).every(week => week.count === 0)).toBe(true)
  })
})
