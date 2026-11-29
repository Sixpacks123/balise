import { eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import { parseDuration } from '#shared/schemas/time'
import { addTestMember, createTestUser, createTestWorkspace, useTestDb } from '../../test/db'
import { timers } from '../db/schema'
import { listActivity } from './activity'
import { createProject, updateProject } from './projects'
import { createTask, updateTask } from './tasks'
import { deleteTimeEntry, getTimer, listTimeEntries, logTime, startTimer, stopTimer, updateTimeEntry } from './time'

const db = useTestDb()

async function setup() {
  const owner = await createTestUser(db)
  const workspace = await createTestWorkspace(db, owner.id)
  const project = await createProject(db, owner.id, workspace.id, { key: 'TIM', name: 'Time', description: '' })
  const add = (title: string, projectId = project.id) => createTask(db, owner.id, workspace.id, {
    projectId, parentId: null, title, description: '', status: 'todo', priority: 'none', assigneeId: null, dueDate: null, recurrence: null, labelIds: [], milestoneId: null, cycleId: null, releaseIds: []
  })
  return { owner, workspace, project, add }
}

describe('time tracking', () => {
  it('reads durations in hours, hours and minutes, or days of 8 hours', () => {
    expect(parseDuration('1.5')).toBe(90)
    expect(parseDuration('1,25')).toBe(75)
    expect(parseDuration('1h30')).toBe(90)
    expect(parseDuration('1h 30m')).toBe(90)
    expect(parseDuration('45min')).toBe(45)
    expect(parseDuration('2d')).toBe(960)
    expect(parseDuration('1d 4h')).toBe(720)
    expect(parseDuration('1j')).toBe(480)
    expect(parseDuration('')).toBeNull()
    expect(parseDuration('0')).toBeNull()
    expect(parseDuration('soon')).toBeNull()
  })

  it('keeps the estimate on the task and the entries in its activity', async () => {
    const { owner, workspace, add } = await setup()
    const task = await add('Login')
    expect((await updateTask(db, owner.id, workspace.id, task.id, { estimateMinutes: 240 })).estimateMinutes).toBe(240)

    const entry = await logTime(db, owner.id, workspace.id, task.id, { date: '2026-11-23', minutes: 90, note: 'Form' })
    expect(entry).toMatchObject({ ref: 'TIM-1', taskTitle: 'Login', projectName: 'Time', userId: owner.id, date: '2026-11-23', minutes: 90, note: 'Form' })
    expect(await updateTimeEntry(db, owner.id, workspace.id, entry.id, { minutes: 120 })).toMatchObject({ minutes: 120, note: 'Form' })
    await deleteTimeEntry(db, owner.id, workspace.id, entry.id)

    const activity = await listActivity(db, owner.id, workspace.id, { taskId: task.id, limit: 10 })
    expect(activity.map(a => a.action)).toEqual(['time_deleted', 'time_updated', 'time_logged', 'updated', 'created'])
    expect(activity[2]!.data).toMatchObject({ ref: 'TIM-1', minutes: 90, date: '2026-11-23' })
  })

  it('lets members log their own time, viewers only read, and admins delete any entry', async () => {
    const { owner, workspace, add } = await setup()
    const task = await add('Login')
    const member = await addTestMember(db, workspace.id, 'member')
    const other = await addTestMember(db, workspace.id, 'member')
    const viewer = await addTestMember(db, workspace.id, 'viewer')

    const entry = await logTime(db, member.id, workspace.id, task.id, { date: '2026-11-23', minutes: 30, note: '' })
    await expect(logTime(db, viewer.id, workspace.id, task.id, { date: '2026-11-23', minutes: 30, note: '' })).rejects.toMatchObject({ status: 403 })
    expect(await listTimeEntries(db, viewer.id, workspace.id, { taskId: task.id })).toHaveLength(1)
    await expect(updateTimeEntry(db, other.id, workspace.id, entry.id, { minutes: 10 })).rejects.toMatchObject({ status: 403 })
    await expect(deleteTimeEntry(db, other.id, workspace.id, entry.id)).rejects.toMatchObject({ status: 403 })
    await expect(updateTimeEntry(db, owner.id, workspace.id, entry.id, { minutes: 10 })).rejects.toMatchObject({ status: 403 })
    await deleteTimeEntry(db, owner.id, workspace.id, entry.id)
    expect(await listTimeEntries(db, owner.id, workspace.id, {})).toEqual([])
  })

  it('filters by person, project and period, within the projects the actor sees', async () => {
    const { owner, workspace, project, add } = await setup()
    const secret = await createProject(db, owner.id, workspace.id, { key: 'SEC', name: 'Secret', description: '' })
    await updateProject(db, owner.id, workspace.id, secret.id, { isPrivate: true })
    const member = await addTestMember(db, workspace.id, 'member')
    const task = await add('Login')
    const hidden = await add('Hidden', secret.id)
    await logTime(db, owner.id, workspace.id, task.id, { date: '2026-11-23', minutes: 60, note: '' })
    await logTime(db, owner.id, workspace.id, task.id, { date: '2026-11-30', minutes: 60, note: '' })
    await logTime(db, member.id, workspace.id, task.id, { date: '2026-11-24', minutes: 30, note: '' })
    await logTime(db, owner.id, workspace.id, hidden.id, { date: '2026-11-25', minutes: 15, note: '' })

    const week = { from: '2026-11-23', to: '2026-11-29' }
    expect((await listTimeEntries(db, owner.id, workspace.id, { ...week, userId: owner.id })).map(e => e.ref)).toEqual(['SEC-1', 'TIM-1'])
    expect((await listTimeEntries(db, owner.id, workspace.id, { ...week, projectId: project.id })).map(e => e.date)).toEqual(['2026-11-24', '2026-11-23'])
    expect((await listTimeEntries(db, member.id, workspace.id, week)).map(e => e.ref)).toEqual(['TIM-1', 'TIM-1'])

    const outsider = await createTestUser(db)
    await createTestWorkspace(db, outsider.id)
    await expect(listTimeEntries(db, outsider.id, workspace.id, {})).rejects.toMatchObject({ status: 404 })
  })

  it('runs one timer per person: starting another stops the first into an entry', async () => {
    const { owner, workspace, add } = await setup()
    const first = await add('Login')
    const second = await add('Signup')
    await expect(stopTimer(db, owner.id, workspace.id)).rejects.toMatchObject({ status: 404 })

    expect(await startTimer(db, owner.id, workspace.id, first.id)).toMatchObject({ taskId: first.id, ref: 'TIM-1' })
    await db.update(timers).set({ startedAt: new Date(Date.now() - 25 * 60000) }).where(eq(timers.userId, owner.id))
    expect(await startTimer(db, owner.id, workspace.id, second.id)).toMatchObject({ taskId: second.id, ref: 'TIM-2' })
    expect(await listTimeEntries(db, owner.id, workspace.id, { taskId: first.id })).toMatchObject([{ minutes: 25 }])

    const entry = await stopTimer(db, owner.id, workspace.id)
    expect(entry).toMatchObject({ taskId: second.id, minutes: 1 })
    expect(await getTimer(db, owner.id, workspace.id)).toBeNull()
  })
})
