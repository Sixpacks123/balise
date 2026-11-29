import { and, eq, sql } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import type { CreateTaskInput } from '#shared/schemas/tasks'
import { addTestMember, createTestUser, createTestWorkspace, useTestDb } from '../../test/db'
import { activityLog, tasks } from '../db/schema'
import { setGuestProjects } from './members'
import {
  createCycle, createMilestone, createRelease, createSavedFilter, deleteSavedFilter, getPlanningReport, healthOf, horizonOf, listCycles, listMilestones, listReleases, listSavedFilters, updateMilestone, updateRelease
} from './planning'
import { createProject, setProjectMember, updateProject } from './projects'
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

  it('flags milestones and releases whose tasks wait on a later or unplanned blocker', async () => {
    const { owner, workspace, project } = await setup()
    const add = (title: string, fields: Partial<CreateTaskInput> = {}) => createTask(db, owner.id, workspace.id, { ...base, projectId: project.id, title, ...fields })
    const earlier = await createMilestone(db, owner.id, workspace.id, { projectId: project.id, name: 'Alpha', description: '', targetDate: '2026-12-01' })
    const milestone = await createMilestone(db, owner.id, workspace.id, { projectId: project.id, name: 'MVP', description: '', targetDate: '2026-12-15' })
    const release = await createRelease(db, owner.id, workspace.id, { projectId: project.id, name: 'v1.0.0', description: '', targetDate: '2026-12-15' })
    const planned = { milestoneId: milestone.id, releaseIds: [release.id] }
    const onTime = await add('On time', { dueDate: '2026-12-10' })
    const inEarlier = await add('In an earlier milestone', { milestoneId: earlier.id })
    const inside = await add('Inside, undated', planned)
    const late = await add('Late', { dueDate: '2026-12-20' })
    const unplanned = await add('Unplanned')
    const task = await add('Ship', planned)
    const risks = async () => [
      (await listMilestones(db, owner.id, workspace.id, project.id)).find(m => m.id === milestone.id)!.lateBlockers,
      (await listReleases(db, owner.id, workspace.id, project.id))[0]!.lateBlockers
    ]

    await updateTask(db, owner.id, workspace.id, task.id, { blockedByIds: [onTime.id, inEarlier.id, inside.id] })
    expect(await risks()).toEqual([[], []])

    await updateTask(db, owner.id, workspace.id, task.id, { blockedByIds: [onTime.id, inside.id, late.id, unplanned.id] })
    expect((await risks()).map(refs => refs.toSorted())).toEqual([[late.ref, unplanned.ref], [late.ref, unplanned.ref]])

    await updateMilestone(db, owner.id, workspace.id, milestone.id, { targetDate: null })
    expect((await risks())[0]).toEqual([])

    await updateTask(db, owner.id, workspace.id, late.id, { status: 'done' })
    await updateTask(db, owner.id, workspace.id, unplanned.id, { status: 'canceled' })
    expect(await risks()).toEqual([[], []])
  })

  it('leaves out blockers of a project the actor cannot see', async () => {
    const { owner, workspace, project } = await setup()
    const secret = await createProject(db, owner.id, workspace.id, { key: 'SEC', name: 'Secret', description: '' })
    await updateProject(db, owner.id, workspace.id, secret.id, { isPrivate: true })
    const viewer = await addTestMember(db, workspace.id, 'member')
    await setProjectMember(db, owner.id, workspace.id, project.id, viewer.id, 'viewer')
    const milestone = await createMilestone(db, owner.id, workspace.id, { projectId: project.id, name: 'MVP', description: '', targetDate: '2026-12-15' })
    const hidden = await createTask(db, owner.id, workspace.id, { ...base, projectId: secret.id, title: 'Hidden' })
    const task = await createTask(db, owner.id, workspace.id, { ...base, projectId: project.id, title: 'Ship', milestoneId: milestone.id })
    await updateTask(db, owner.id, workspace.id, task.id, { blockedByIds: [hidden.id] })

    expect((await listMilestones(db, owner.id, workspace.id, project.id))[0]!.lateBlockers).toEqual([hidden.ref])
    expect((await listMilestones(db, viewer.id, workspace.id, project.id))[0]!.lateBlockers).toEqual([])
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

describe('shared cycles and reports', () => {
  it('shares a workspace cycle between projects', async () => {
    const { owner, workspace, project } = await setup()
    const other = await createProject(db, owner.id, workspace.id, { key: 'OTH', name: 'Other', description: '' })
    const own = await createCycle(db, owner.id, workspace.id, { projectId: other.id, name: 'Other sprint', startDate: '2026-12-01', endDate: '2026-12-14' })
    const shared = await createCycle(db, owner.id, workspace.id, { projectId: null, name: 'Sprint 1', startDate: '2026-12-01', endDate: '2026-12-14' })

    await createTask(db, owner.id, workspace.id, { ...base, projectId: project.id, title: 'A', cycleId: shared.id })
    await createTask(db, owner.id, workspace.id, { ...base, projectId: other.id, title: 'B', cycleId: shared.id })
    await expect(createTask(db, owner.id, workspace.id, { ...base, projectId: project.id, title: 'C', cycleId: own.id })).rejects.toMatchObject({ status: 400 })

    expect((await listCycles(db, owner.id, workspace.id, project.id)).map(c => [c.name, c.progress.total])).toEqual([['Sprint 1', 2]])
    expect(await listCycles(db, owner.id, workspace.id)).toHaveLength(2)

    const guest = await addTestMember(db, workspace.id, 'guest')
    await setGuestProjects(db, owner.id, workspace.id, guest.id, [project.id])
    expect((await listCycles(db, guest.id, workspace.id)).map(c => [c.name, c.progress.total])).toEqual([['Sprint 1', 1]])
  })

  it('reports scope, done tasks per day and load per assignee', async () => {
    const { owner, workspace, project } = await setup()
    const day = (offset: number) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10)
    const cycle = await createCycle(db, owner.id, workspace.id, { projectId: project.id, name: 'Sprint', startDate: day(-3), endDate: day(2) })
    const planned = { ...base, projectId: project.id, cycleId: cycle.id }
    const a = await createTask(db, owner.id, workspace.id, { ...planned, title: 'A', assigneeId: owner.id })
    await createTask(db, owner.id, workspace.id, { ...planned, title: 'B', assigneeId: owner.id })
    await createTask(db, owner.id, workspace.id, { ...planned, title: 'C' })
    await createTask(db, owner.id, workspace.id, { ...planned, title: 'D', status: 'canceled' })
    await updateTask(db, owner.id, workspace.id, a.id, { status: 'done' })
    await db.update(tasks).set({ createdAt: new Date(`${day(-3)}T09:00:00Z`) }).where(eq(tasks.cycleId, cycle.id))
    await db.update(activityLog).set({ createdAt: new Date(`${day(-1)}T09:00:00Z`) }).where(and(eq(activityLog.entityId, a.id), sql`${activityLog.data}->>'status' = 'done'`))

    const report = await getPlanningReport(db, owner.id, workspace.id, 'cycle', cycle.id)
    expect(report).toMatchObject({ name: 'Sprint', startDate: day(-3), endDate: day(2), total: 3, done: 1 })
    expect(report.days.map(d => [d.scope, d.done])).toEqual([[3, 0], [3, 0], [3, 1], [3, 1], [null, null], [null, null]])
    expect(report.days.map(d => d.idealLeft)).toEqual([3, 2.4, 1.8, 1.2, 0.6, 0])
    expect(report.behind).toBe(1)
    expect(report.load).toEqual([
      { assigneeId: owner.id, name: 'Test', open: 1, done: 1 },
      { assigneeId: null, name: null, open: 1, done: 0 }
    ])
  })

  it('reports a milestone until its target date and hides other projects from guests', async () => {
    const { owner, workspace, project } = await setup()
    const milestone = await createMilestone(db, owner.id, workspace.id, { projectId: project.id, name: 'MVP', description: '', targetDate: null })
    const report = await getPlanningReport(db, owner.id, workspace.id, 'milestone', milestone.id)
    expect(report.days).toHaveLength(1)

    const guest = await addTestMember(db, workspace.id, 'guest')
    await expect(getPlanningReport(db, guest.id, workspace.id, 'milestone', milestone.id)).rejects.toMatchObject({ status: 404 })
  })
})

describe('health', () => {
  const createdAt = new Date('2026-11-01T00:00:00')
  const at = (date: string) => new Date(`${date}T12:00:00`)
  const item = (done: number, total = 10) => ({ createdAt, targetDate: '2026-11-30', finished: false, progress: { done, total } })

  it('compares the share done with the time gone', () => {
    expect(healthOf(item(5), at('2026-11-15'))).toBe('on_track')
    expect(healthOf(item(2), at('2026-11-15'))).toBe('needs_attention')
    expect(healthOf(item(0), at('2026-11-25'))).toBe('at_risk')
    expect(healthOf(item(9), at('2026-12-01'))).toBe('at_risk')
  })

  it('says nothing without target, tasks, or once finished', () => {
    expect(healthOf({ ...item(0), targetDate: null }, at('2026-11-15'))).toBeNull()
    expect(healthOf(item(0, 0), at('2026-11-15'))).toBeNull()
    expect(healthOf(item(10), at('2026-12-15'))).toBeNull()
    expect(healthOf({ ...item(1), finished: true }, at('2026-12-15'))).toBeNull()
  })
})

describe('horizon', () => {
  const now = new Date('2026-11-28T12:00:00Z')
  const item = (targetDate: string | null, done = 0) => ({ targetDate, finished: false, progress: { done, total: 4 } })

  it('places an item by its target date', () => {
    expect(horizonOf(item('2026-11-01'), now)).toBe('now')
    expect(horizonOf(item('2026-12-29'), now)).toBe('now')
    expect(horizonOf(item('2027-01-15'), now)).toBe('next')
    expect(horizonOf(item('2027-06-01'), now)).toBe('later')
  })

  it('places an undated item by whether it started, and a finished one apart', () => {
    expect(horizonOf(item(null, 1), now)).toBe('now')
    expect(horizonOf(item(null), now)).toBe('later')
    expect(horizonOf({ ...item('2026-12-01'), finished: true }, now)).toBe('done')
  })
})
