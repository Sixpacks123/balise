import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import type { TaskImport } from '#shared/schemas/imports'
import { addTestMember, createTestUser, createTestWorkspace, useTestDb } from '../../test/db'
import { importTasks, previewImport } from './imports'
import { createLabel, listLabels } from './labels'
import { createProject } from './projects'
import { listTasks } from './tasks'

const db = useTestDb()

const maxBytes = 1_000_000
const fixture = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), 'utf8')
const input = (source: TaskImport['source'], content: string): TaskImport => ({ source, content, columns: {}, statuses: {}, priorities: {} })

async function setup() {
  const owner = await createTestUser(db)
  const workspace = await createTestWorkspace(db, owner.id)
  const project = await createProject(db, owner.id, workspace.id, { key: 'IMP', name: 'Import', description: '' })
  return { owner, workspace, project }
}

describe('imports', () => {
  it('imports the CSV template with its labels', async () => {
    const { owner, workspace, project } = await setup()
    await createLabel(db, owner.id, workspace.id, { name: 'Docs', color: 'info' })

    const result = await importTasks(db, owner.id, workspace.id, project.id, input('csv', fixture('public/import-template.csv')), maxBytes)

    expect(result).toEqual({ created: 2, skipped: 0 })
    const tasks = await listTasks(db, owner.id, workspace.id, { projectId: project.id, limit: 50 })
    const labels = await listLabels(db, owner.id, workspace.id)
    expect(labels.map(label => label.name)).toEqual(['Docs', 'infra', 'ops'])
    const staging = tasks.find(task => task.ref === 'IMP-1')!
    expect(staging).toMatchObject({ title: 'Set up the staging server', description: 'Docker, then the reverse proxy', status: 'in_progress', priority: 'high', dueDate: '2026-12-15' })
    expect(staging.labelIds.sort()).toEqual(labels.filter(label => label.name !== 'Docs').map(label => label.id).sort())
    expect(tasks.find(task => task.ref === 'IMP-2')!.labelIds).toEqual([labels[0]!.id])
  })

  it('assigns by email the members who can see the project', async () => {
    const { owner, workspace, project } = await setup()
    const member = await addTestMember(db, workspace.id, 'member')
    const csv = `Title;Assignee\nMine;${member.email.toUpperCase()}\nNobody;someone@else.test\n`

    const preview = await previewImport(db, owner.id, workspace.id, project.id, input('csv', csv), maxBytes)
    expect(preview.rows.map(row => row.warnings)).toEqual([[], ['unknownAssignee']])

    await importTasks(db, owner.id, workspace.id, project.id, input('csv', csv), maxBytes)
    const tasks = await listTasks(db, owner.id, workspace.id, { projectId: project.id, limit: 50 })
    expect(tasks.map(task => [task.title, task.assigneeId])).toEqual([['Mine', member.id], ['Nobody', null]])
  })

  it('previews a Jira export with its statuses, priorities, dates and repeated labels', async () => {
    const { owner, workspace, project } = await setup()

    const preview = await previewImport(db, owner.id, workspace.id, project.id, input('jira', fixture('test/fixtures/imports/jira.csv')), maxBytes)

    expect(preview.columns).toMatchObject({ title: 'Summary', status: 'Status', dueDate: 'Due date', labels: 'Labels' })
    expect(preview.statuses).toEqual({ 'In Progress': 'in_progress', 'To Do': 'todo', 'Won\'t Do': 'canceled' })
    expect(preview.priorities).toEqual({ Highest: 'urgent', Lowest: 'low', Medium: 'medium' })
    expect(preview.newLabels).toEqual(['bug', 'frontend', 'ui'])
    expect(preview.rows[0]).toMatchObject({ row: 2, title: 'Login fails on Safari', dueDate: '2026-12-15', labels: ['bug', 'frontend'], warnings: ['unknownAssignee'], errors: [] })
  })

  it('applies the columns and values chosen by the user', async () => {
    const { owner, workspace, project } = await setup()

    const preview = await previewImport(db, owner.id, workspace.id, project.id, {
      ...input('jira', fixture('test/fixtures/imports/jira.csv')),
      columns: { title: 'Issue key', labels: null },
      statuses: { 'Won\'t Do': 'done' }
    }, maxBytes)

    expect(preview.rows.map(row => row.title)).toEqual(['WEB-12', 'WEB-13', 'WEB-14'])
    expect(preview.rows[0]!.labels).toEqual([])
    expect(preview.statuses['Won\'t Do']).toBe('done')
  })

  it('skips the rows with errors of a Plane export', async () => {
    const { owner, workspace, project } = await setup()

    const preview = await previewImport(db, owner.id, workspace.id, project.id, input('plane', fixture('test/fixtures/imports/plane.csv')), maxBytes)
    expect(preview.rows.map(row => [row.row, row.errors])).toEqual([[2, []], [3, []], [4, ['missingTitle']]])

    expect(await importTasks(db, owner.id, workspace.id, project.id, input('plane', fixture('test/fixtures/imports/plane.csv')), maxBytes)).toEqual({ created: 2, skipped: 1 })
    const tasks = await listTasks(db, owner.id, workspace.id, { projectId: project.id, limit: 50 })
    expect(tasks.map(task => [task.title, task.status, task.priority, task.dueDate])).toEqual([
      ['Pricing page', 'backlog', 'urgent', '2026-12-01'],
      ['Newsletter form', 'done', 'none', null]
    ])
  })

  it('imports the open cards of a Trello board, a list giving the status', async () => {
    const { owner, workspace, project } = await setup()

    const preview = await previewImport(db, owner.id, workspace.id, project.id, input('trello', fixture('test/fixtures/imports/trello.json')), maxBytes)
    expect(preview).toMatchObject({ ignored: 2, statuses: { 'To Do': 'todo', 'Doing': 'in_progress' }, newLabels: ['Feature', 'red'] })

    await importTasks(db, owner.id, workspace.id, project.id, input('trello', fixture('test/fixtures/imports/trello.json')), maxBytes)
    const tasks = await listTasks(db, owner.id, workspace.id, { projectId: project.id, limit: 50 })
    expect(tasks.map(task => [task.title, task.description, task.status, task.dueDate, task.labelIds.length])).toEqual([
      ['Calendar view', 'Month and week', 'todo', '2026-12-20', 1],
      ['Fix the sync', '', 'in_progress', null, 1]
    ])
  })

  it('rejects a file that is not a Trello export, too large, or without any task', async () => {
    const { owner, workspace, project } = await setup()

    await expect(previewImport(db, owner.id, workspace.id, project.id, input('trello', '{"cards": 1}'), maxBytes)).rejects.toMatchObject({ statusCode: 400 })
    await expect(previewImport(db, owner.id, workspace.id, project.id, input('csv', 'Title\nA\n'), 5)).rejects.toMatchObject({ statusCode: 413 })
    await expect(importTasks(db, owner.id, workspace.id, project.id, input('csv', 'Title,Status\n,Done\n'), maxBytes)).rejects.toMatchObject({ statusCode: 400 })
  })

  it('is reserved to the admins of the project', async () => {
    const { workspace, project } = await setup()
    const member = await addTestMember(db, workspace.id, 'member')
    const stranger = await createTestUser(db)

    await expect(previewImport(db, member.id, workspace.id, project.id, input('csv', 'Title\nA\n'), maxBytes)).rejects.toMatchObject({ statusCode: 403 })
    await expect(importTasks(db, stranger.id, workspace.id, project.id, input('csv', 'Title\nA\n'), maxBytes)).rejects.toMatchObject({ statusCode: 404 })
  })
})
