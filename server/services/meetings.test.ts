import { describe, expect, it } from 'vitest'
import { createMeetingSchema } from '#shared/schemas/meetings'
import { addTestMember, createTestUser, createTestWorkspace, useTestDb } from '../../test/db'
import { createMeeting, createMeetingTasks, deleteMeeting, getMeeting, listMeetings, meetingMarkdown, updateMeeting } from './meetings'
import { listNotifications, sendReminders } from './notifications'
import { createProject, updateProject } from './projects'
import { getTask } from './tasks'

const db = useTestDb()

async function setup() {
  const owner = await createTestUser(db)
  const workspace = await createTestWorkspace(db, owner.id)
  const project = await createProject(db, owner.id, workspace.id, { key: 'MTG', name: 'Meetings', description: '' })
  return { owner, workspace, project }
}

const meeting = (projectId: string, fields: Partial<Record<string, unknown>> = {}) =>
  createMeetingSchema.parse({ projectId, title: 'Weekly', startsAt: '2026-12-01T09:00:00Z', ...fields })

describe('meetings', () => {
  it('invites the participants, except the author, and reminds them before it starts', async () => {
    const { owner, workspace, project } = await setup()
    const member = await addTestMember(db, workspace.id, 'member')
    const created = await createMeeting(db, owner.id, workspace.id, meeting(project.id, { participantIds: [owner.id, member.id], guests: ['Client'], agenda: ['Demo', 'Budget'] }))
    expect(created).toMatchObject({ participantIds: expect.arrayContaining([owner.id, member.id]), guests: ['Client'], agenda: ['Demo', 'Budget'], actions: [] })

    expect((await listNotifications(db, member.id, workspace.id)).map(n => [n.kind, n.meeting?.title])).toEqual([['meeting_invited', 'Weekly']])
    expect(await listNotifications(db, owner.id, workspace.id)).toEqual([])

    const soon = async (userId: string) => (await listNotifications(db, userId, workspace.id)).filter(n => n.kind === 'meeting_soon').length
    await sendReminders(db, new Date('2026-12-01T08:30:00Z'))
    expect(await soon(member.id)).toBe(0)
    await sendReminders(db, new Date('2026-12-01T08:50:00Z'))
    await sendReminders(db, new Date('2026-12-01T08:51:00Z'))
    expect([await soon(member.id), await soon(owner.id)]).toEqual([1, 1])
  })

  it('refuses a participant who cannot see the project', async () => {
    const { owner, workspace, project } = await setup()
    const member = await addTestMember(db, workspace.id, 'member')
    await updateProject(db, owner.id, workspace.id, project.id, { isPrivate: true })

    await expect(createMeeting(db, owner.id, workspace.id, meeting(project.id, { participantIds: [member.id] }))).rejects.toMatchObject({ status: 400 })
    await expect(listMeetings(db, member.id, workspace.id, project.id)).rejects.toMatchObject({ status: 404 })
  })

  it('turns chosen action lines into tasks once, with assignee and due date', async () => {
    const { owner, workspace, project } = await setup()
    const paul = await addTestMember(db, workspace.id, 'member')
    const created = await createMeeting(db, owner.id, workspace.id, meeting(project.id))
    const notes = `Launch review.\n- Action: prepare the demo @${paul.email.split('@')[0]} 05/12\n- Action: book the room @nobody`
    const saved = await updateMeeting(db, owner.id, workspace.id, created.id, { notes })
    expect(saved.actions.map(a => [a.title, a.assigneeId, a.due, a.converted])).toEqual([
      ['prepare the demo', paul.id, '2026-12-05', false],
      ['book the room', null, null, false]
    ])

    const after = await createMeetingTasks(db, owner.id, workspace.id, created.id, [saved.actions[0]!.text])
    expect(after.actions[0]).toMatchObject({ converted: true, task: { ref: 'MTG-1', status: 'todo' } })
    expect(await getTask(db, owner.id, workspace.id, after.actions[0]!.task!.id)).toMatchObject({ title: 'prepare the demo', assigneeId: paul.id, dueDate: '2026-12-05' })

    const again = await createMeetingTasks(db, owner.id, workspace.id, created.id, saved.actions.map(a => a.text))
    expect(again.actions.map(a => a.task?.ref)).toEqual(['MTG-1', 'MTG-2'])
    await expect(createMeetingTasks(db, owner.id, workspace.id, created.id, ['call Bob'])).rejects.toMatchObject({ status: 400 })
  })

  it('lets a viewer read but not write or create tasks', async () => {
    const { owner, workspace, project } = await setup()
    const viewer = await addTestMember(db, workspace.id, 'viewer')
    const created = await createMeeting(db, owner.id, workspace.id, meeting(project.id, { notes: 'Action: write the plan' }))

    expect((await getMeeting(db, viewer.id, workspace.id, created.id)).actions).toHaveLength(1)
    await expect(updateMeeting(db, viewer.id, workspace.id, created.id, { title: 'No' })).rejects.toMatchObject({ status: 403 })
    await expect(createMeetingTasks(db, viewer.id, workspace.id, created.id, ['write the plan'])).rejects.toMatchObject({ status: 403 })
    await expect(deleteMeeting(db, viewer.id, workspace.id, created.id)).rejects.toMatchObject({ status: 403 })
  })

  it('answers 404 for a meeting of another workspace', async () => {
    const { owner, workspace, project } = await setup()
    const other = await createTestWorkspace(db, owner.id)
    const created = await createMeeting(db, owner.id, workspace.id, meeting(project.id))

    await expect(getMeeting(db, owner.id, other.id, created.id)).rejects.toMatchObject({ status: 404 })
  })

  it('writes the minutes as Markdown', async () => {
    const { owner, workspace, project } = await setup()
    const created = await createMeeting(db, owner.id, workspace.id, meeting(project.id, { participantIds: [owner.id], guests: ['Client'], location: 'Room 2', agenda: ['Demo'], notes: 'All good.\nAction: send the slides' }))

    const { markdown } = await meetingMarkdown(db, owner.id, workspace.id, created.id, 'fr', 'Europe/Paris')
    expect(markdown).toBe([
      '# Weekly',
      '',
      '- Date : mardi 1 décembre 2026 à 10:00 (60 min)',
      '- Lieu : Room 2',
      '- Participants : Test, Client',
      '',
      '## Ordre du jour',
      '',
      '1. Demo',
      '',
      '## Compte rendu',
      '',
      'All good.\nAction: send the slides',
      '',
      '## Actions',
      '',
      '- [ ] send the slides',
      ''
    ].join('\n'))
  })
})
