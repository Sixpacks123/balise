import { describe, expect, it } from 'vitest'
import { createCalendarFeedSchema } from '#shared/schemas/calendar'
import { addTestMember, createTestUser, createTestWorkspace, useTestDb } from '../../test/db'
import { createCalendarFeed, deleteCalendarFeed, listCalendarFeeds, renderCalendarFeed, updateCalendarFeed } from './calendar'
import { removeMember } from './members'
import { createMeeting } from './meetings'
import { createReminder } from './notifications'
import * as planning from './planning'
import { createProject, updateProject } from './projects'
import { createTask } from './tasks'
import { createTodo } from './todos'

const db = useTestDb()
const base = 'https://balise.example.com/'

function inDays(days: number) {
  return new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10)
}

async function setup() {
  const owner = await createTestUser(db)
  const workspace = await createTestWorkspace(db, owner.id)
  const project = await createProject(db, owner.id, workspace.id, { key: 'CAL', name: 'Calendar', description: '' })
  const secret = await createProject(db, owner.id, workspace.id, { key: 'SEC', name: 'Secret', description: '' })
  await updateProject(db, owner.id, workspace.id, secret.id, { isPrivate: true })
  return { owner, workspace, project, secret }
}

const task = (projectId: string, title: string, assigneeId: string, dueDate: string) => ({
  projectId, parentId: null, title, description: '', status: 'todo' as const, priority: 'none' as const, assigneeId, dueDate, recurrence: null, labelIds: [], milestoneId: null, cycleId: null, releaseIds: []
})

describe('calendar feeds', () => {
  it('lists my dated tasks, reminders, to-dos and the planning of my projects', async () => {
    const { owner, workspace, project } = await setup()
    const due = await createTask(db, owner.id, workspace.id, task(project.id, 'Ship, now; really', owner.id, inDays(3)))
    await createReminder(db, owner.id, workspace.id, due.id, new Date(Date.now() + 86_400_000))
    await createTodo(db, owner.id, workspace.id, { title: 'Call the bank', notes: '', dueDate: inDays(1) })
    await planning.createMilestone(db, owner.id, workspace.id, { projectId: project.id, name: 'Beta', description: '', targetDate: inDays(10) })
    const kickoff = await createMeeting(db, owner.id, workspace.id, { projectId: project.id, title: 'Kickoff', startsAt: new Date(`${inDays(2)}T09:00:00Z`), durationMinutes: 30, location: 'Room 2', participantIds: [], guests: [], agenda: [], notes: '' })

    const { token } = await createCalendarFeed(db, owner.id, workspace.id, createCalendarFeedSchema.parse({ locale: 'fr' }))
    const ics = await renderCalendarFeed(db, token, base)

    expect(ics).toContain(`SUMMARY:${due.ref} Ship\\, now\\; really`)
    expect(ics).toContain(`URL:https://balise.example.com/projects/CAL/tasks/1`)
    expect(ics).toContain(`SUMMARY:Rappel : ${due.ref} Ship`)
    expect(ics).toContain('SUMMARY:To-do : Call the bank')
    expect(ics).toContain('SUMMARY:Jalon : Beta')
    expect(ics).toContain('SUMMARY:Kickoff')
    expect(ics).toContain(`DTSTART:${inDays(2).replaceAll('-', '')}T090000Z`)
    expect(ics.replaceAll('\r\n ', '')).toContain(`URL:https://balise.example.com/projects/CAL/meetings?meeting=${kickoff.id}`)
    expect((await listCalendarFeeds(db, owner.id, workspace.id))[0]!.lastUsedAt).not.toBeNull()
  })

  it('keeps to the chosen content and to what the owner can see', async () => {
    const { owner, workspace, project, secret } = await setup()
    const member = await addTestMember(db, workspace.id, 'member')
    await createTask(db, owner.id, workspace.id, task(project.id, 'Visible', member.id, inDays(2)))
    await createTask(db, owner.id, workspace.id, task(secret.id, 'Hidden', owner.id, inDays(2)))
    await planning.createMilestone(db, owner.id, workspace.id, { projectId: secret.id, name: 'Secret launch', description: '', targetDate: inDays(5) })

    const { feed, token } = await createCalendarFeed(db, member.id, workspace.id, createCalendarFeedSchema.parse({ include: ['tasks'] }))
    let ics = await renderCalendarFeed(db, token, base)
    expect(ics).toContain('Visible')
    expect(ics).not.toContain('Hidden')

    await updateCalendarFeed(db, member.id, workspace.id, feed.id, { include: ['planning'] })
    ics = await renderCalendarFeed(db, token, base)
    expect(ics).not.toContain('Visible')
    expect(ics).not.toContain('Secret launch')

    await expect(updateCalendarFeed(db, owner.id, workspace.id, feed.id, { locale: 'fr' })).rejects.toMatchObject({ status: 404 })
    await removeMember(db, owner.id, workspace.id, member.id)
    await expect(renderCalendarFeed(db, token, base)).rejects.toMatchObject({ status: 404 })
  })

  it('gives a project feed its planning only, and a new URL invalidates the old one', async () => {
    const { owner, workspace, project, secret } = await setup()
    await planning.createRelease(db, owner.id, workspace.id, { projectId: project.id, name: 'v1.0', description: '', targetDate: inDays(7) })
    await planning.createRelease(db, owner.id, workspace.id, { projectId: secret.id, name: 'v9.9', description: '', targetDate: inDays(7) })

    const first = await createCalendarFeed(db, owner.id, workspace.id, createCalendarFeedSchema.parse({ projectId: project.id, include: ['tasks'] }))
    expect(first.feed.include).toEqual(['planning'])
    const ics = await renderCalendarFeed(db, first.token, base)
    expect(ics).toContain('SUMMARY:Release v1.0')
    expect(ics).not.toContain('v9.9')
    expect(ics).toContain('X-WR-CALNAME:Balise · Calendar')

    const second = await createCalendarFeed(db, owner.id, workspace.id, createCalendarFeedSchema.parse({ projectId: project.id }))
    expect(second.feed.id).toBe(first.feed.id)
    await expect(renderCalendarFeed(db, first.token, base)).rejects.toMatchObject({ status: 404 })
    await renderCalendarFeed(db, second.token, base)

    await deleteCalendarFeed(db, owner.id, workspace.id, second.feed.id)
    await expect(renderCalendarFeed(db, second.token, base)).rejects.toMatchObject({ status: 404 })
  })
})
