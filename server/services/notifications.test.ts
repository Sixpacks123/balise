import { describe, expect, it } from 'vitest'
import type { CreateTaskInput } from '#shared/schemas/tasks'
import { addTestMember, createTestUser, createTestWorkspace, useTestDb } from '../../test/db'
import { createReminder, deleteReminder, listNotifications, listReminders, markNotificationsRead, sendReminders } from './notifications'
import { createProject } from './projects'
import { createTask, updateTask } from './tasks'

const db = useTestDb()

const base: Omit<CreateTaskInput, 'projectId' | 'title'> = { parentId: null, description: '', status: 'todo', priority: 'none', assigneeId: null, dueDate: null, recurrence: null, labelIds: [], milestoneId: null, cycleId: null, releaseIds: [] }

async function setup() {
  const owner = await createTestUser(db)
  const workspace = await createTestWorkspace(db, owner.id)
  const project = await createProject(db, owner.id, workspace.id, { key: 'BAL', name: 'Balise', description: '' })
  return { owner, workspace, project }
}

describe('reminders and notifications', () => {
  it('turns a due reminder into a notification once', async () => {
    const { owner, workspace, project } = await setup()
    const task = await createTask(db, owner.id, workspace.id, { ...base, projectId: project.id, title: 'Call the client' })
    const reminder = await createReminder(db, owner.id, workspace.id, task.id, new Date('2026-12-01T09:00:00Z'))

    await sendReminders(db, new Date('2026-12-01T08:59:00Z'))
    expect(await listNotifications(db, owner.id, workspace.id)).toEqual([])

    await sendReminders(db, new Date('2026-12-01T09:00:30Z'))
    await sendReminders(db, new Date('2026-12-01T09:01:30Z'))
    expect(await listNotifications(db, owner.id, workspace.id)).toMatchObject([{ kind: 'reminder', ref: 'BAL-1', title: 'Call the client', readAt: null }])
    expect(await listReminders(db, owner.id, workspace.id, task.id)).toMatchObject([{ id: reminder.id, sentAt: expect.any(Date) }])

    await markNotificationsRead(db, owner.id, workspace.id)
    expect(await listNotifications(db, owner.id, workspace.id)).toMatchObject([{ readAt: expect.any(Date) }])
  })

  it('notifies the assignee the day before the due date, unless the task is done', async () => {
    const { owner, workspace, project } = await setup()
    const member = await addTestMember(db, workspace.id, 'member')
    await createTask(db, owner.id, workspace.id, { ...base, projectId: project.id, title: 'Ship', assigneeId: member.id, dueDate: '2026-12-02' })
    const done = await createTask(db, owner.id, workspace.id, { ...base, projectId: project.id, title: 'Already shipped', assigneeId: member.id, dueDate: '2026-12-02' })
    await updateTask(db, owner.id, workspace.id, done.id, { status: 'done' })

    await sendReminders(db, new Date('2026-12-01T10:00:00Z'))
    await sendReminders(db, new Date('2026-12-01T10:01:00Z'))
    expect((await listNotifications(db, member.id, workspace.id)).filter(n => n.kind === 'due')).toMatchObject([{ title: 'Ship', dueDate: '2026-12-02' }])
    expect(await listNotifications(db, owner.id, workspace.id)).toEqual([])
  })

  it('keeps reminders personal and inside their workspace', async () => {
    const { owner, workspace, project } = await setup()
    const member = await addTestMember(db, workspace.id, 'viewer')
    const outsider = await setup()
    const task = await createTask(db, owner.id, workspace.id, { ...base, projectId: project.id, title: 'Task' })
    const reminder = await createReminder(db, owner.id, workspace.id, task.id, new Date())

    expect(await listReminders(db, member.id, workspace.id, task.id)).toEqual([])
    await expect(deleteReminder(db, member.id, workspace.id, reminder.id)).rejects.toMatchObject({ status: 404 })
    await expect(createReminder(db, outsider.owner.id, outsider.workspace.id, task.id, new Date())).rejects.toMatchObject({ status: 404 })
    await createReminder(db, member.id, workspace.id, task.id, new Date())
  })
})
