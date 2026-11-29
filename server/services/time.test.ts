import { eq } from 'drizzle-orm'
import { describe, expect, it, vi } from 'vitest'
import { durationSchema, parseDuration, updateTimeEntrySchema } from '#shared/schemas/time'
import { addTestMember, createTestUser, createTestWorkspace, useTestDb } from '../../test/db'
import { timers } from '../db/schema'
import { listActivity } from './activity'
import { createProject, updateProject } from './projects'
import { createTask, listTasks, updateTask } from './tasks'
import { cancelTimer, deleteTimeEntry, getTaskSpent, getTimer, listTimeEntries, logTime, startTimer, stopTimer, updateTimeEntry } from './time'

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
    expect(parseDuration('0.001')).toBeNull()
    expect(durationSchema.safeParse('1'.repeat(51)).success).toBe(false)
    expect(updateTimeEntrySchema.safeParse({}).success).toBe(false)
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
    expect(activity.slice(0, 5).map(a => a.action)).toEqual(['time_deleted', 'time_updated', 'time_logged', 'updated', 'created'])
    expect(activity[2]!.data).toMatchObject({ ref: 'TIM-1', minutes: 90, date: '2026-11-23' })

    await updateTask(db, owner.id, workspace.id, task.id, { recurrence: 'daily' })
    await updateTask(db, owner.id, workspace.id, task.id, { status: 'done' })
    const tasks = await listTasks(db, owner.id, workspace.id, { limit: 10 })
    expect(tasks.find(t => t.ref === 'TIM-2')).toMatchObject({ title: 'Login', estimateMinutes: 240 })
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

  it('refuses more than 24 hours for a person on a day', async () => {
    const { owner, workspace, add } = await setup()
    const task = await add('Login')
    const member = await addTestMember(db, workspace.id, 'member')
    const entry = await logTime(db, owner.id, workspace.id, task.id, { date: '2026-11-23', minutes: 20 * 60, note: '' })

    await expect(logTime(db, owner.id, workspace.id, task.id, { date: '2026-11-23', minutes: 5 * 60, note: '' })).rejects.toMatchObject({ status: 400 })
    await logTime(db, owner.id, workspace.id, task.id, { date: '2026-11-23', minutes: 4 * 60, note: '' })
    await logTime(db, member.id, workspace.id, task.id, { date: '2026-11-23', minutes: 5 * 60, note: '' })
    await expect(updateTimeEntry(db, owner.id, workspace.id, entry.id, { minutes: 21 * 60 })).rejects.toMatchObject({ status: 400 })
    expect(await updateTimeEntry(db, owner.id, workspace.id, entry.id, { minutes: 19 * 60 })).toMatchObject({ minutes: 19 * 60 })
  })

  it('refuses the entries of another workspace', async () => {
    const { owner, workspace, add } = await setup()
    const task = await add('Login')
    const entry = await logTime(db, owner.id, workspace.id, task.id, { date: '2026-11-23', minutes: 30, note: '' })
    const outsider = await createTestUser(db)
    const elsewhere = await createTestWorkspace(db, outsider.id)

    await expect(logTime(db, outsider.id, elsewhere.id, task.id, { date: '2026-11-23', minutes: 30, note: '' })).rejects.toMatchObject({ status: 404 })
    await expect(updateTimeEntry(db, outsider.id, elsewhere.id, entry.id, { minutes: 10 })).rejects.toMatchObject({ status: 404 })
    await expect(deleteTimeEntry(db, outsider.id, elsewhere.id, entry.id)).rejects.toMatchObject({ status: 404 })
    await expect(updateTimeEntry(db, owner.id, elsewhere.id, entry.id, { minutes: 10 })).rejects.toMatchObject({ status: 404 })
  })

  it('runs one timer per person: starting another stops the first into an entry', async () => {
    const { owner, workspace, add } = await setup()
    const first = await add('Login')
    const second = await add('Signup')
    await expect(stopTimer(db, owner.id, workspace.id)).rejects.toMatchObject({ status: 404 })

    expect(await startTimer(db, owner.id, workspace.id, first.id, '2026-11-23')).toMatchObject({ taskId: first.id, ref: 'TIM-1' })
    await db.update(timers).set({ startedAt: new Date(Date.now() - 25 * 60000) }).where(eq(timers.userId, owner.id))
    expect(await startTimer(db, owner.id, workspace.id, second.id, '2026-11-24')).toMatchObject({ taskId: second.id, ref: 'TIM-2' })
    expect(await listTimeEntries(db, owner.id, workspace.id, { taskId: first.id })).toMatchObject([{ minutes: 25, date: '2026-11-23' }])

    expect(await stopTimer(db, owner.id, workspace.id)).toMatchObject({ taskId: second.id, minutes: 1, date: '2026-11-24' })
    expect(await getTimer(db, owner.id, workspace.id)).toBeNull()
  })

  it('dates the entry with the local day the timer started on, not the UTC one', async () => {
    const { owner, workspace, add } = await setup()
    const task = await add('Login')
    await startTimer(db, owner.id, workspace.id, task.id, '2026-11-30')
    await db.update(timers).set({ startedAt: new Date('2026-11-29T23:30:00Z') }).where(eq(timers.userId, owner.id))
    vi.useFakeTimers({ now: new Date('2026-11-30T00:15:00Z'), toFake: ['Date'] })
    try {
      expect(await stopTimer(db, owner.id, workspace.id)).toMatchObject({ date: '2026-11-30', minutes: 45 })
    } finally {
      vi.useRealTimers()
    }
  })

  it('refuses to stop a timer of more than a day, which can be canceled', async () => {
    const { owner, workspace, add } = await setup()
    const task = await add('Login')
    await startTimer(db, owner.id, workspace.id, task.id, '2026-11-23')
    await db.update(timers).set({ startedAt: new Date(Date.now() - 25 * 3600000) }).where(eq(timers.userId, owner.id))

    await expect(stopTimer(db, owner.id, workspace.id)).rejects.toMatchObject({ status: 409 })
    expect(await getTimer(db, owner.id, workspace.id)).toMatchObject({ taskId: task.id })
    await cancelTimer(db, owner.id, workspace.id)
    expect(await getTimer(db, owner.id, workspace.id)).toBeNull()
    expect(await listTimeEntries(db, owner.id, workspace.id, { taskId: task.id })).toEqual([])
    await expect(cancelTimer(db, owner.id, workspace.id)).rejects.toMatchObject({ status: 404 })
  })

  it('drops the timer without an entry when its project became private to someone else', async () => {
    const { owner, workspace, project, add } = await setup()
    const task = await add('Login')
    const member = await addTestMember(db, workspace.id, 'member')
    await startTimer(db, member.id, workspace.id, task.id, '2026-11-23')
    await updateProject(db, owner.id, workspace.id, project.id, { isPrivate: true })

    expect(await getTimer(db, member.id, workspace.id)).toBeNull()
    expect(await stopTimer(db, member.id, workspace.id)).toBeNull()
    expect(await listTimeEntries(db, owner.id, workspace.id, { taskId: task.id })).toEqual([])
    await expect(stopTimer(db, member.id, workspace.id)).rejects.toMatchObject({ status: 404 })
  })

  it('keeps one timer when two start at the same time', async () => {
    const { owner, workspace, add } = await setup()
    const [first, second] = await Promise.all([add('Login'), add('Signup')])

    const results = await Promise.allSettled([
      startTimer(db, owner.id, workspace.id, first.id, '2026-11-23'),
      startTimer(db, owner.id, workspace.id, second.id, '2026-11-23')
    ])
    for (const result of results) {
      if (result.status === 'rejected') expect(result.reason).toMatchObject({ status: 409 })
    }
    expect(results.some(result => result.status === 'fulfilled')).toBe(true)
    expect(await db.select().from(timers).where(eq(timers.userId, owner.id))).toHaveLength(1)
  })

  it('sums the time spent on a task', async () => {
    const { owner, workspace, add } = await setup()
    const task = await add('Login')
    expect(await getTaskSpent(db, owner.id, workspace.id, task.id)).toBe(0)
    await logTime(db, owner.id, workspace.id, task.id, { date: '2026-11-23', minutes: 30, note: '' })
    await logTime(db, owner.id, workspace.id, task.id, { date: '2026-11-24', minutes: 45, note: '' })
    expect(await getTaskSpent(db, owner.id, workspace.id, task.id)).toBe(75)
  })
})
