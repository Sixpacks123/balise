import { randomInt } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { and, eq } from 'drizzle-orm'
import { describe, expect, it } from 'vitest'
import { importMaxBytes, taskImportSchema, type TaskImport } from '#shared/schemas/imports'
import { addTestMember, createTestUser, createTestWorkspace, useTestDb } from '../../test/db'
import { activityLog, gitlabIssueQueue, gitlabLinks, users } from '../db/schema'
import { importTasks, previewImport } from './imports'
import { createLabel, listLabels } from './labels'
import { createProject, setProjectMember, updateProject } from './projects'
import { listTasks } from './tasks'

const db = useTestDb()

const fixture = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8')
const input = (source: TaskImport['source'], content: string): TaskImport => ({ source, content, columns: {}, statuses: {}, priorities: {} })

async function setup() {
  const owner = await createTestUser(db)
  const workspace = await createTestWorkspace(db, owner.id)
  const project = await createProject(db, owner.id, workspace.id, { key: 'IMP', name: 'Import', description: '' })
  const tasksOf = () => listTasks(db, owner.id, workspace.id, { projectId: project.id, limit: 50 })
  return { owner, workspace, project, tasksOf }
}

describe('imports', () => {
  it('imports the CSV template with its labels, one activity entry per task', async () => {
    const { owner, workspace, project, tasksOf } = await setup()
    await createLabel(db, owner.id, workspace.id, { name: 'Docs', color: 'info' })

    const result = await importTasks(db, owner.id, workspace.id, project.id, input('csv', fixture('public/import-template.csv')))

    expect(result).toEqual({ created: 2, skipped: 0 })
    const tasks = await tasksOf()
    const labels = await listLabels(db, owner.id, workspace.id)
    expect(labels.map(label => label.name)).toEqual(['Docs', 'infra', 'ops'])
    const staging = tasks.find(task => task.ref === 'IMP-1')!
    expect(staging).toMatchObject({ title: 'Set up the staging server', description: 'Docker, then the reverse proxy', status: 'in_progress', priority: 'high', dueDate: '2026-12-15' })
    expect(staging.labelIds.sort()).toEqual(labels.filter(label => label.name !== 'Docs').map(label => label.id).sort())
    expect(tasks.find(task => task.ref === 'IMP-2')!.labelIds).toEqual([labels[0]!.id])
    const entries = await db.select().from(activityLog).where(and(eq(activityLog.workspaceId, workspace.id), eq(activityLog.action, 'created')))
    expect(entries.filter(entry => entry.entityType === 'task').map(entry => entry.data.ref).sort()).toEqual(['IMP-1', 'IMP-2'])
    expect(entries.filter(entry => entry.entityType === 'label').map(entry => entry.data.name).sort()).toEqual(['Docs', 'infra', 'ops'])
  })

  it('assigns by email, or by name when one member has it, among the members who see the project', async () => {
    const { owner, workspace, project, tasksOf } = await setup()
    const jane = await addTestMember(db, workspace.id, 'member')
    const twin1 = await addTestMember(db, workspace.id, 'member')
    const twin2 = await addTestMember(db, workspace.id, 'member')
    await db.update(users).set({ name: 'Jane Doe' }).where(eq(users.id, jane.id))
    for (const twin of [twin1, twin2]) await db.update(users).set({ name: 'Max' }).where(eq(users.id, twin.id))
    const csv = `Title;Assignee\nBy email;${jane.email.toUpperCase()}\nBy name;jane doe\nTwo members;Max\nNobody;someone@else.test\n`

    const preview = await previewImport(db, owner.id, workspace.id, project.id, input('csv', csv))
    expect(preview.rows.map(row => [row.title, row.warnings])).toEqual([
      ['Two members', ['unknownAssignee']],
      ['Nobody', ['unknownAssignee']],
      ['By email', []],
      ['By name', []]
    ])

    await importTasks(db, owner.id, workspace.id, project.id, input('csv', csv))
    expect((await tasksOf()).map(task => task.assigneeId)).toEqual([jane.id, jane.id, null, null])
  })

  it('leaves unassigned a member who cannot see a private project', async () => {
    const { owner, workspace } = await setup()
    const member = await addTestMember(db, workspace.id, 'member')
    const secret = await createProject(db, owner.id, workspace.id, { key: 'SEC', name: 'Secret', description: '' })
    await updateProject(db, owner.id, workspace.id, secret.id, { isPrivate: true })

    const preview = await previewImport(db, owner.id, workspace.id, secret.id, input('csv', `Title,Assignee\nHidden,${member.email}\n`))

    expect(preview.rows[0]!.warnings).toEqual(['unknownAssignee'])
  })

  it('previews a Jira export with its statuses, priorities, dates and repeated labels', async () => {
    const { owner, workspace, project } = await setup()

    const preview = await previewImport(db, owner.id, workspace.id, project.id, input('jira', fixture('test/fixtures/imports/jira.csv')))

    expect(preview.columns).toMatchObject({ title: 'Summary', status: 'Status', dueDate: 'Due date', labels: 'Labels' })
    expect(preview.statuses).toEqual({ 'In Progress': 'in_progress', 'To Do': 'todo', 'Won\'t Do': 'canceled' })
    expect(preview.priorities).toEqual({ Highest: 'urgent', Lowest: 'low', Medium: 'medium' })
    expect(preview.newLabels).toEqual(['bug', 'frontend', 'ui'])
    expect(preview.counts).toEqual({ rows: 3, importable: 3, withProblems: 1, ignored: 0, gitlabIssues: 0 })
    expect(preview.rows[0]).toMatchObject({ row: 2, title: 'Login fails on Safari', dueDate: '2026-12-15', labels: ['bug', 'frontend'], warnings: ['unknownAssignee'], errors: [] })
  })

  it('applies the columns and values chosen by the user, whatever their names', async () => {
    const { owner, workspace, project } = await setup()

    const preview = await previewImport(db, owner.id, workspace.id, project.id, {
      ...input('jira', fixture('test/fixtures/imports/jira.csv')),
      columns: { title: 'Issue key', labels: null },
      statuses: { 'Won\'t Do': 'done' }
    })
    expect(preview.rows.map(row => row.title)).toEqual(['WEB-12', 'WEB-13', 'WEB-14'])
    expect(preview.rows[0]!.labels).toEqual([])
    expect(preview.statuses['Won\'t Do']).toBe('done')

    const tricky = await previewImport(db, owner.id, workspace.id, project.id, {
      ...input('csv', 'Title,Status,Priority\nA,constructor,__proto__\nB,toString,hasOwnProperty\n'),
      priorities: { hasOwnProperty: 'high' as const }
    })
    expect(tricky.rows.map(row => [row.status, row.priority])).toEqual([['todo', 'none'], ['todo', 'high']])
  })

  it('reads day-first dates in a CSV separated by semicolons only', async () => {
    const { owner, workspace, project } = await setup()

    const french = await previewImport(db, owner.id, workspace.id, project.id, input('csv', 'Title;Due date\nA;05/12/2026\n'))
    const english = await previewImport(db, owner.id, workspace.id, project.id, input('csv', 'Title,Due date\nA,05/12/2026\n'))

    expect(french.rows[0]).toMatchObject({ dueDate: '2026-12-05', warnings: [] })
    expect(english.rows[0]).toMatchObject({ dueDate: null, warnings: ['invalidDueDate'] })
  })

  it('skips the rows with errors of a Plane export, and assigns by display name', async () => {
    const { owner, workspace, project, tasksOf } = await setup()
    const jane = await addTestMember(db, workspace.id, 'member')
    await db.update(users).set({ name: 'Jane Doe' }).where(eq(users.id, jane.id))

    const preview = await previewImport(db, owner.id, workspace.id, project.id, input('plane', fixture('test/fixtures/imports/plane.csv')))
    expect(preview.rows.map(row => [row.row, row.errors])).toEqual([[4, ['missingTitle']], [2, []], [3, []]])

    expect(await importTasks(db, owner.id, workspace.id, project.id, input('plane', fixture('test/fixtures/imports/plane.csv')))).toEqual({ created: 2, skipped: 1 })
    expect((await tasksOf()).map(task => [task.title, task.status, task.priority, task.dueDate, task.assigneeId])).toEqual([
      ['Pricing page', 'backlog', 'urgent', '2026-12-01', jane.id],
      ['Newsletter form', 'done', 'none', null, null]
    ])
  })

  it('imports the open cards of a Trello board, a list giving the status', async () => {
    const { owner, workspace, project, tasksOf } = await setup()

    const preview = await previewImport(db, owner.id, workspace.id, project.id, input('trello', fixture('test/fixtures/imports/trello.json')))
    expect(preview).toMatchObject({ counts: { ignored: 2 }, statuses: { 'To Do': 'todo', 'Doing': 'in_progress' }, newLabels: ['Feature', 'red'] })

    await importTasks(db, owner.id, workspace.id, project.id, input('trello', fixture('test/fixtures/imports/trello.json')))
    expect((await tasksOf()).map(task => [task.title, task.description, task.status, task.dueDate, task.labelIds.length])).toEqual([
      ['Calendar view', 'Month and week', 'todo', '2026-12-20', 1],
      ['Fix the sync', '', 'in_progress', null, 1]
    ])
  })

  it('queues a GitLab issue for each imported task that is not finished', async () => {
    const { owner, workspace, project } = await setup()
    await db.insert(gitlabLinks).values({ workspaceId: workspace.id, projectId: project.id, gitlabProjectId: randomInt(1_000_000_000), path: 'g/p', webUrl: 'https://gitlab.example.com/g/p', mode: 'two_way' })
    const csv = 'Title,Status\nOpen,Todo\nShipped,Done\nDropped,Canceled\n'

    expect((await previewImport(db, owner.id, workspace.id, project.id, input('csv', csv))).counts.gitlabIssues).toBe(1)

    await importTasks(db, owner.id, workspace.id, project.id, input('csv', csv))
    expect(await db.select().from(gitlabIssueQueue).where(eq(gitlabIssueQueue.workspaceId, workspace.id))).toHaveLength(1)
  })

  it('strips null characters and checks titles, descriptions and labels with the task schemas', async () => {
    const { owner, workspace, project } = await setup()
    const csv = `Title,Description,Labels\n"Nul\u0000 byte",,"ok,${'x'.repeat(51)}"\n${'t'.repeat(301)},,\nLong,${'d'.repeat(20001)},\n`

    const preview = await previewImport(db, owner.id, workspace.id, project.id, input('csv', csv))

    expect(preview.rows.map(row => [row.row, row.errors, row.warnings])).toEqual([
      [2, [], ['invalidLabel']],
      [3, ['invalidTitle'], []],
      [4, ['invalidDescription'], []]
    ])
    expect(preview.rows[0]).toMatchObject({ title: 'Nul byte', labels: ['ok'] })
  })

  it('rejects a broken file, a file without any task, too many new labels and an archived project', async () => {
    const { owner, workspace, project } = await setup()
    const preview = (content: string, source: TaskImport['source'] = 'csv') => previewImport(db, owner.id, workspace.id, project.id, input(source, content))
    const manyLabels = `Title,Labels\n${Array.from({ length: 6 }, (_, row) => `T${row},"${Array.from({ length: 20 }, (_, i) => `l${row}-${i}`).join(',')}"`).join('\n')}`

    expect(taskImportSchema.safeParse({ source: 'csv', content: 'x'.repeat(importMaxBytes + 1) }).success).toBe(false)
    await expect(preview('{"cards": 1}', 'trello')).rejects.toMatchObject({ statusCode: 400 })
    await expect(preview('Title\n"Unclosed\n')).rejects.toMatchObject({ statusCode: 400, message: 'Unclosed quote in the CSV file, row 2' })
    await expect(preview(manyLabels)).rejects.toMatchObject({ statusCode: 400, message: 'An import creates at most 100 labels, this one would create 120' })
    await expect(importTasks(db, owner.id, workspace.id, project.id, input('csv', 'Title,Status\n,Done\n'))).rejects.toMatchObject({ statusCode: 400 })
    await updateProject(db, owner.id, workspace.id, project.id, { archived: true })
    await expect(preview('Title\nA\n')).rejects.toMatchObject({ statusCode: 409 })
  })

  it('is reserved to the admins of the project, who must be members of the workspace to create labels', async () => {
    const { owner, workspace, project } = await setup()
    const member = await addTestMember(db, workspace.id, 'member')
    const viewer = await addTestMember(db, workspace.id, 'viewer')
    await setProjectMember(db, owner.id, workspace.id, project.id, viewer.id, 'admin')
    const stranger = await createTestUser(db)

    await expect(previewImport(db, member.id, workspace.id, project.id, input('csv', 'Title\nA\n'))).rejects.toMatchObject({ statusCode: 403 })
    await expect(importTasks(db, stranger.id, workspace.id, project.id, input('csv', 'Title\nA\n'))).rejects.toMatchObject({ statusCode: 404 })
    await expect(importTasks(db, viewer.id, workspace.id, project.id, input('csv', 'Title,Labels\nA,new\n'))).rejects.toMatchObject({ statusCode: 403 })
    expect(await importTasks(db, viewer.id, workspace.id, project.id, input('csv', 'Title\nA\n'))).toEqual({ created: 1, skipped: 0 })
  })
})
