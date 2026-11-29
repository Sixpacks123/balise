import { and, eq } from 'drizzle-orm'
import type { CreateTaskInput } from '#shared/schemas/tasks'
import { describe, expect, it } from 'vitest'
import { notifications, statusReports } from '../db/schema'
import { addTestMember, createTestUser, createTestWorkspace, useTestDb } from '../../test/db'
import { acceptIntakeRequest, createIntakeRequest } from './intake'
import { listNotifications } from './notifications'
import { createMilestone } from './planning'
import { createProject, setProjectMember, updateProject } from './projects'
import {
  createStatusReport, deleteStatusReport, getStatusReport, listStatusReports, publishStatusReport, remindStatusReports,
  statusReportHtml, statusReportMarkdown, statusReportRecipients, suggestWeather, updateStatusReport
} from './status-reports'
import { createTask, updateTask } from './tasks'

const db = useTestDb()

const blank: Omit<CreateTaskInput, 'projectId' | 'title' | 'status'> = { parentId: null, description: '', priority: 'none', assigneeId: null, dueDate: null, recurrence: null, labelIds: [], milestoneId: null, cycleId: null, releaseIds: [] }

function day(offset: number) {
  return new Date(Date.now() + offset * 86_400_000).toISOString().slice(0, 10)
}

async function setup() {
  const owner = await createTestUser(db)
  const workspace = await createTestWorkspace(db, owner.id)
  const project = await createProject(db, owner.id, workspace.id, { key: 'WEB', name: 'Web', description: '' })
  const task = (title: string, fields: Partial<CreateTaskInput> = {}) =>
    createTask(db, owner.id, workspace.id, { ...blank, status: 'todo', projectId: project.id, title, ...fields })
  return { owner, workspace, project, task }
}

describe('status reports', () => {
  it('computes done, overdue, upcoming, blocked and new requests over the period', async () => {
    const { owner, workspace, project, task } = await setup()
    const shipped = await task('Ship the login')
    await updateTask(db, owner.id, workspace.id, shipped.id, { status: 'done' })
    await task('Fix the footer', { dueDate: day(-3), assigneeId: owner.id })
    await task('Write the docs', { dueDate: day(5) })
    await task('Far away', { dueDate: day(40) })
    const blocker = await task('Pick a host')
    const blocked = await task('Deploy')
    await updateTask(db, owner.id, workspace.id, blocked.id, { blockedByIds: [blocker.id] })
    const request = await createIntakeRequest(db, owner.id, workspace.id, { title: 'Dark mode', description: '' })
    await acceptIntakeRequest(db, owner.id, workspace.id, request.id, { projectId: project.id, status: 'todo', priority: 'none', assigneeId: null })

    const report = await createStatusReport(db, owner.id, workspace.id, { projectId: project.id })
    expect(report).toMatchObject({ periodStart: day(-6), periodEnd: day(0), weather: 'sunny', publishedAt: null, suggestedWeather: 'sunny' })
    const { content } = report
    expect(content.done.map(line => line.title)).toEqual(['Ship the login'])
    expect(content.overdue).toEqual([expect.objectContaining({ ref: 'WEB-2', title: 'Fix the footer', assignee: 'Test', dueDate: day(-3) })])
    expect(content.upcoming.map(line => line.title)).toEqual(['Write the docs'])
    expect(content.blocked).toEqual([expect.objectContaining({ title: 'Deploy', blockedBy: ['WEB-5'] })])
    expect(content.created).toHaveLength(7)
    expect(content.created.filter(line => line.fromIntake).map(line => line.title)).toEqual(['Dark mode'])

    const past = await createStatusReport(db, owner.id, workspace.id, { projectId: project.id, periodStart: day(-30), periodEnd: day(-20) })
    expect(past.content.done).toEqual([])
    expect(past.content.created).toEqual([])
  })

  it('suggests the weather from the health of the open milestones', async () => {
    expect(suggestWeather([])).toBe('sunny')
    expect(suggestWeather([{ kind: 'milestone', name: 'A', targetDate: null, health: 'needs_attention', done: 0, total: 1 }])).toBe('cloudy')
    expect(suggestWeather([
      { kind: 'milestone', name: 'A', targetDate: null, health: 'needs_attention', done: 0, total: 1 },
      { kind: 'release', name: 'B', targetDate: null, health: 'at_risk', done: 0, total: 1 }
    ])).toBe('stormy')

    const { owner, workspace, project, task } = await setup()
    const late = await createMilestone(db, owner.id, workspace.id, { projectId: project.id, name: 'Beta', description: '', targetDate: day(-1) })
    await task('Open', { milestoneId: late.id })
    const report = await createStatusReport(db, owner.id, workspace.id, { projectId: project.id })
    expect(report).toMatchObject({ weather: 'stormy', content: { plans: [{ kind: 'milestone', name: 'Beta', health: 'at_risk', done: 0, total: 1 }] } })
  })

  it('freezes the report on publication, without the tasks left out, and notifies the readers', async () => {
    const { owner, workspace, project, task } = await setup()
    const reader = await addTestMember(db, workspace.id, 'member')
    const keep = await task('Keep me', { dueDate: day(-1) })
    const drop = await task('Drop me', { dueDate: day(-1) })
    const draft = await createStatusReport(db, owner.id, workspace.id, { projectId: project.id })

    await expect(getStatusReport(db, reader.id, workspace.id, draft.id)).rejects.toMatchObject({ status: 404 })
    expect(await listStatusReports(db, reader.id, workspace.id, project.id)).toEqual([])

    await updateStatusReport(db, owner.id, workspace.id, draft.id, { weather: 'cloudy', comment: 'Slower week.', excludedTaskIds: [drop.id, drop.id] })
    const published = await publishStatusReport(db, owner.id, workspace.id, draft.id)
    expect(published).toMatchObject({ weather: 'cloudy', comment: 'Slower week.', publishedById: owner.id, suggestedWeather: null })
    expect(published.content.overdue.map(line => line.taskId)).toEqual([keep.id])

    await updateTask(db, owner.id, workspace.id, keep.id, { status: 'done' })
    expect((await getStatusReport(db, reader.id, workspace.id, draft.id)).content.overdue.map(line => line.title)).toEqual(['Keep me'])
    expect(await listStatusReports(db, reader.id, workspace.id, project.id)).toMatchObject([{ id: draft.id, weather: 'cloudy' }])

    expect(await listNotifications(db, reader.id, workspace.id)).toMatchObject([{ kind: 'status_report', statusReportId: draft.id, project: { key: 'WEB', name: 'Web' } }])
    expect(await listNotifications(db, owner.id, workspace.id)).toEqual([])

    await expect(updateStatusReport(db, owner.id, workspace.id, draft.id, { comment: 'Changed' })).rejects.toMatchObject({ status: 409 })
    await expect(publishStatusReport(db, owner.id, workspace.id, draft.id)).rejects.toMatchObject({ status: 409 })
  })

  it('leaves writes to project admins and refuses other workspaces', async () => {
    const { owner, workspace, project } = await setup()
    const member = await addTestMember(db, workspace.id, 'member')
    await expect(createStatusReport(db, member.id, workspace.id, { projectId: project.id })).rejects.toMatchObject({ status: 403 })
    await setProjectMember(db, owner.id, workspace.id, project.id, member.id, 'admin')
    const report = await createStatusReport(db, member.id, workspace.id, { projectId: project.id })

    const viewer = await addTestMember(db, workspace.id, 'viewer')
    await publishStatusReport(db, member.id, workspace.id, report.id)
    await expect(deleteStatusReport(db, viewer.id, workspace.id, report.id)).rejects.toMatchObject({ status: 403 })

    const stranger = await createTestUser(db)
    const other = await createTestWorkspace(db, stranger.id)
    await expect(getStatusReport(db, stranger.id, other.id, report.id)).rejects.toMatchObject({ status: 404 })
    await expect(getStatusReport(db, stranger.id, workspace.id, report.id)).rejects.toMatchObject({ status: 404 })

    await deleteStatusReport(db, member.id, workspace.id, report.id)
    expect(await listStatusReports(db, owner.id, workspace.id, project.id)).toEqual([])
  })

  it('checks the period', async () => {
    const { owner, workspace, project } = await setup()
    await expect(createStatusReport(db, owner.id, workspace.id, { projectId: project.id, periodStart: '2026-11-10', periodEnd: '2026-11-01' })).rejects.toMatchObject({ status: 400 })
    await expect(createStatusReport(db, owner.id, workspace.id, { projectId: project.id, periodStart: '2026-01-01', periodEnd: '2026-11-01' })).rejects.toMatchObject({ status: 400 })
    const report = await createStatusReport(db, owner.id, workspace.id, { projectId: project.id, periodEnd: '2026-11-27' })
    expect(report).toMatchObject({ periodStart: '2026-11-21', periodEnd: '2026-11-27' })
    await expect(updateStatusReport(db, owner.id, workspace.id, report.id, { periodStart: '2026-11-28' })).rejects.toMatchObject({ status: 400 })
  })

  it('renders Markdown and HTML, and sends only to people who can see the project', async () => {
    const { owner, workspace, project, task } = await setup()
    await task('Fix <the> footer', { dueDate: '2026-11-25' })
    const report = await createStatusReport(db, owner.id, workspace.id, { projectId: project.id, periodStart: '2026-11-23', periodEnd: '2026-11-27' })
    await updateStatusReport(db, owner.id, workspace.id, report.id, { comment: 'Good week.' })
    await expect(statusReportRecipients(db, owner.id, workspace.id, report.id, { userIds: [], emails: ['a@b.c'] })).rejects.toMatchObject({ status: 409 })
    await publishStatusReport(db, owner.id, workspace.id, report.id)

    const { markdown } = await statusReportMarkdown(db, owner.id, workspace.id, report.id, 'fr')
    expect(markdown).toBe([
      '# Point d\'avancement · Web',
      '',
      '23 nov. 2026 – 27 nov. 2026 · ☀️ Ça va',
      '',
      '## Commentaire',
      '',
      'Good week.',
      '',
      '## En retard',
      '',
      '- WEB-1 Fix <the> footer, échéance 25 nov. 2026',
      ''
    ].join('\n'))
    const { html } = await statusReportHtml(db, owner.id, workspace.id, report.id, 'en')
    expect(html).toContain('<li>WEB-1 Fix &lt;the&gt; footer, due Nov 25, 2026</li>')

    const reader = await addTestMember(db, workspace.id, 'member')
    expect(await statusReportRecipients(db, owner.id, workspace.id, report.id, { userIds: [reader.id], emails: ['Client@Example.com'] })).toEqual([reader.email, 'client@example.com'])
    await updateProject(db, owner.id, workspace.id, project.id, { isPrivate: true })
    await expect(statusReportRecipients(db, owner.id, workspace.id, report.id, { userIds: [reader.id], emails: [] })).rejects.toMatchObject({ status: 400 })
  })

  it('reminds the lead on Friday until a report comes out', async () => {
    const { owner, workspace, project } = await setup()
    await updateProject(db, owner.id, workspace.id, project.id, { leadId: owner.id, reportReminder: true })
    const friday = new Date('2026-11-27T09:00:00Z')
    const mine = () => db.select({ key: notifications.key }).from(notifications).where(and(eq(notifications.userId, owner.id), eq(notifications.kind, 'status_report_due')))

    await remindStatusReports(db, new Date('2026-11-26T09:00:00Z'))
    await remindStatusReports(db, new Date('2026-11-27T07:00:00Z'))
    expect(await mine()).toEqual([])
    await remindStatusReports(db, friday)
    await remindStatusReports(db, friday)
    expect(await mine()).toEqual([{ key: `status_report_due:${project.id}:2026-11-27` }])
    expect(await listNotifications(db, owner.id, workspace.id)).toMatchObject([{ kind: 'status_report_due', project: { key: 'WEB' } }])

    const report = await createStatusReport(db, owner.id, workspace.id, { projectId: project.id })
    await publishStatusReport(db, owner.id, workspace.id, report.id)
    await db.update(statusReports).set({ publishedAt: new Date('2026-12-02T10:00:00Z') }).where(eq(statusReports.id, report.id))
    await remindStatusReports(db, new Date('2026-12-04T09:00:00Z'))
    expect(await mine()).toHaveLength(1)
  })
})
