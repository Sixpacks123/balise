import { describe, expect, it } from 'vitest'
import type { CreateTaskInput } from '#shared/schemas/tasks'
import { addTestMember, createTestUser, createTestWorkspace, useTestDb } from '../../test/db'
import {
  createCycle, createMilestone, createRelease, createSavedFilter, deleteSavedFilter, listCycles, listMilestones, listReleases, listSavedFilters, updateMilestone, updateRelease
} from './planning'
import { createProject } from './projects'
import { createTask, listTasks, updateTask } from './tasks'

const db = useTestDb()

const base: Omit<CreateTaskInput, 'projectId' | 'title'> = { parentId: null, description: '', status: 'todo', priority: 'none', assigneeId: null, dueDate: null, recurrence: null, labelIds: [], milestoneId: null, cycleId: null, releaseIds: [] }

async function setup() {
  const owner = await createTestUser(db)
  const workspace = await createTestWorkspace(db, owner.id)
  const project = await createProject(db, owner.id, workspace.id, { key: 'BAL', name: 'Balise', description: '' })
  return { owner, workspace, project }
}

describe('planning', () => {
  it('tracks milestone, cycle and release progress from their tasks', async () => {
    const { owner, workspace, project } = await setup()
    const milestone = await createMilestone(db, owner.id, workspace.id, { projectId: project.id, name: 'MVP', description: '', targetDate: '2026-12-31' })
    const cycle = await createCycle(db, owner.id, workspace.id, { projectId: project.id, name: 'Sprint 1', startDate: '2026-12-01', endDate: '2026-12-14' })
    const release = await createRelease(db, owner.id, workspace.id, { projectId: project.id, name: 'v1.0.0', description: '', targetDate: null })
    const planned = { milestoneId: milestone.id, cycleId: cycle.id, releaseIds: [release.id] }

    const a = await createTask(db, owner.id, workspace.id, { ...base, ...planned, projectId: project.id, title: 'A' })
    await createTask(db, owner.id, workspace.id, { ...base, ...planned, projectId: project.id, title: 'B' })
    await createTask(db, owner.id, workspace.id, { ...base, ...planned, projectId: project.id, title: 'C', status: 'canceled' })
    await updateTask(db, owner.id, workspace.id, a.id, { status: 'done' })

    const expected = { total: 2, done: 1 }
    expect((await listMilestones(db, owner.id, workspace.id, project.id))[0]!.progress).toEqual(expected)
    expect((await listCycles(db, owner.id, workspace.id, project.id))[0]!.progress).toEqual(expected)
    expect((await listReleases(db, owner.id, workspace.id, project.id))[0]!.progress).toEqual(expected)
    expect(await listTasks(db, owner.id, workspace.id, { releaseId: release.id, limit: 10 })).toHaveLength(3)
    expect(await listTasks(db, owner.id, workspace.id, { cycleId: cycle.id, status: ['done'], limit: 10 })).toHaveLength(1)

    expect((await updateRelease(db, owner.id, workspace.id, release.id, { released: true })).releasedAt).toBeInstanceOf(Date)
    expect((await updateMilestone(db, owner.id, workspace.id, milestone.id, { closed: true })).closedAt).toBeInstanceOf(Date)
  })

  it('filters tasks by due date for the calendar', async () => {
    const { owner, workspace, project } = await setup()
    await createTask(db, owner.id, workspace.id, { ...base, projectId: project.id, title: 'Nov', dueDate: '2026-11-30' })
    await createTask(db, owner.id, workspace.id, { ...base, projectId: project.id, title: 'Dec', dueDate: '2026-12-10' })

    const december = await listTasks(db, owner.id, workspace.id, { projectId: project.id, dueFrom: '2026-12-01', dueTo: '2026-12-31', limit: 10 })
    expect(december.map(t => t.title)).toEqual(['Dec'])
  })

  it('refuses planning items from another project or workspace', async () => {
    const { owner, workspace, project } = await setup()
    const other = await createProject(db, owner.id, workspace.id, { key: 'OTH', name: 'Other', description: '' })
    const foreign = await createMilestone(db, owner.id, workspace.id, { projectId: other.id, name: 'Elsewhere', description: '', targetDate: null })
    const outsider = await createTestUser(db)
    const outsiderWorkspace = await createTestWorkspace(db, outsider.id)

    await expect(createTask(db, owner.id, workspace.id, { ...base, projectId: project.id, title: 'x', milestoneId: foreign.id })).rejects.toMatchObject({ status: 400 })
    await expect(createCycle(db, outsider.id, outsiderWorkspace.id, { projectId: project.id, name: 'x', startDate: '2026-12-01', endDate: '2026-12-02' })).rejects.toMatchObject({ status: 404 })
    await expect(updateMilestone(db, outsider.id, outsiderWorkspace.id, foreign.id, { name: 'Stolen' })).rejects.toMatchObject({ status: 404 })
  })

  it('keeps saved filters personal', async () => {
    const { owner, workspace, project } = await setup()
    const viewer = await addTestMember(db, workspace.id, 'viewer')

    const filter = await createSavedFilter(db, viewer.id, workspace.id, { projectId: project.id, name: 'Mine', filter: { status: ['todo'], assigneeId: viewer.id } })
    expect(await listSavedFilters(db, viewer.id, workspace.id, project.id)).toEqual([filter])
    expect(await listSavedFilters(db, owner.id, workspace.id, project.id)).toEqual([])
    await expect(deleteSavedFilter(db, owner.id, workspace.id, filter.id)).rejects.toMatchObject({ status: 404 })
  })
})
