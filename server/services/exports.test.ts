import { inflateRawSync } from 'node:zlib'
import { describe, expect, it, vi } from 'vitest'
import { createNoteSchema } from '#shared/schemas/memory'
import { createDecisionSchema } from '#shared/schemas/registers'
import type { CreateTaskInput } from '#shared/schemas/tasks'
import { addTestMember, createTestUser, createTestWorkspace, useTestDb } from '../../test/db'
import { exportMemory, exportRoadmapDocx, exportRoadmapMarkdown, exportSelectedTasks, exportTasksXlsx } from './exports'
import { createLabel } from './labels'
import { createNote } from './memory'
import { createMilestone, createRelease } from './planning'
import { createProject } from './projects'
import { createDecision } from './registers'
import { createTask, listTasks } from './tasks'

const db = useTestDb()

const base: Omit<CreateTaskInput, 'projectId' | 'title'> = { parentId: null, description: '', status: 'todo', priority: 'none', assigneeId: null, dueDate: null, recurrence: null, labelIds: [], milestoneId: null, cycleId: null, releaseIds: [] }

function unzip(buffer: Buffer) {
  const files: Record<string, string> = {}
  let offset = 0
  while (buffer.readUInt32LE(offset) === 0x04034B50) {
    const size = buffer.readUInt32LE(offset + 18)
    const nameLength = buffer.readUInt16LE(offset + 26)
    const name = buffer.subarray(offset + 30, offset + 30 + nameLength).toString()
    const start = offset + 30 + nameLength
    files[name] = inflateRawSync(buffer.subarray(start, start + size)).toString()
    offset = start + size
  }
  return files
}

async function setup() {
  const owner = await createTestUser(db)
  const workspace = await createTestWorkspace(db, owner.id)
  const project = await createProject(db, owner.id, workspace.id, { key: 'BAL', name: 'Balise', description: '' })
  const milestone = await createMilestone(db, owner.id, workspace.id, { projectId: project.id, name: 'MVP', description: 'First usable version', targetDate: '2026-12-15' })
  const release = await createRelease(db, owner.id, workspace.id, { projectId: project.id, name: 'v1.0', description: '', targetDate: null })
  const bug = await createLabel(db, owner.id, workspace.id, { name: 'bug', color: 'error' })
  await createTask(db, owner.id, workspace.id, { ...base, projectId: project.id, title: 'Login & <signup>', status: 'done', milestoneId: milestone.id, releaseIds: [release.id], labelIds: [bug.id] })
  await createTask(db, owner.id, workspace.id, { ...base, projectId: project.id, title: 'Kanban', priority: 'high', milestoneId: milestone.id })
  return { owner, workspace, project }
}

describe('exports', () => {
  it('exports the roadmap as Markdown with the tasks of each milestone and release', async () => {
    const { owner, workspace, project } = await setup()

    const markdown = await exportRoadmapMarkdown(db, owner.id, workspace.id, project.id)

    expect(markdown).toContain('# Balise roadmap')
    expect(markdown).toContain('### MVP\n\n2026-12-15 · 1/2 done\n\nFirst usable version\n\n- BAL-1 Login & <signup> (Done)\n- BAL-2 Kanban (Todo)\n')
    expect(markdown).toContain('### v1.0\n\nNo date · 1/1 done\n\n- BAL-1 Login & <signup> (Done)\n')
  })

  it('exports the roadmap as a Word document', async () => {
    const { owner, workspace, project } = await setup()

    const files = unzip(await exportRoadmapDocx(db, owner.id, workspace.id, project.id))

    expect(Object.keys(files)).toContain('word/styles.xml')
    expect(files['word/document.xml']).toContain('<w:pStyle w:val="Heading2"/></w:pPr><w:r><w:t xml:space="preserve">MVP</w:t>')
    expect(files['word/document.xml']).toContain('• BAL-1 Login &amp; &lt;signup&gt; (Done)')
  })

  it('exports filtered tasks as an Excel sheet', async () => {
    const { owner, workspace, project } = await setup()

    const files = unzip(await exportTasksXlsx(db, owner.id, workspace.id, { projectId: project.id, status: ['done'] }))
    const sheet = files['xl/worksheets/sheet1.xml']!

    expect(sheet).toContain('<t xml:space="preserve">Ref</t>')
    expect(sheet).toContain('Login &amp; &lt;signup&gt;')
    expect(sheet).toContain('<t xml:space="preserve">bug</t>')
    expect(sheet).toContain('<t xml:space="preserve">v1.0</t>')
    expect(sheet).not.toContain('Kanban')
    expect(sheet).toContain('<autoFilter ref="A1:L2"/>')
  })

  it('exports selected tasks as a Markdown table, in the given order', async () => {
    const { owner, workspace, project } = await setup()
    const pipe = await createTask(db, owner.id, workspace.id, { ...base, projectId: project.id, title: 'A | B', dueDate: '2026-12-01', assigneeId: owner.id })
    const tasks = await listTasks(db, owner.id, workspace.id, { projectId: project.id, limit: 10 })
    const kanban = tasks.find(task => task.ref === 'BAL-2')!

    const markdown = await exportSelectedTasks(db, owner.id, workspace.id, { taskIds: [pipe.id, kanban.id], format: 'md' }, 'https://balise.example')

    expect(markdown).toBe([
      '| Ref | Title | Status | Priority | Assignee | Due | Project |',
      '| --- | --- | --- | --- | --- | --- | --- |',
      `| [BAL-3](https://balise.example/projects/BAL/tasks/3) | A \\| B | Todo | No priority | ${owner.name} | 2026-12-01 | Balise |`,
      '| [BAL-2](https://balise.example/projects/BAL/tasks/2) | Kanban | Todo | High |  |  | Balise |'
    ].join('\n') + '\n')
  })

  it('exports selected tasks as an Excel sheet', async () => {
    const { owner, workspace, project } = await setup()
    const tasks = await listTasks(db, owner.id, workspace.id, { projectId: project.id, limit: 10 })

    const files = unzip(await exportSelectedTasks(db, owner.id, workspace.id, { taskIds: [tasks.find(task => task.ref === 'BAL-2')!.id], format: 'xlsx' }, 'https://balise.example') as Buffer)
    const sheet = files['xl/worksheets/sheet1.xml']!

    expect(sheet).toContain('Kanban')
    expect(sheet).not.toContain('Login')
    expect(sheet).toContain('<autoFilter ref="A1:L2"/>')
  })

  it('leaves out selected tasks of another workspace', async () => {
    const { owner, workspace, project } = await setup()
    const [task] = await listTasks(db, owner.id, workspace.id, { projectId: project.id, limit: 1 })
    const other = await createTestUser(db)
    const otherWorkspace = await createTestWorkspace(db, other.id)

    const markdown = await exportSelectedTasks(db, other.id, otherWorkspace.id, { taskIds: [task!.id], format: 'md' }, 'https://balise.example')

    expect(markdown).not.toContain('BAL-')
  })

  it('exports the current memory of a project as Markdown files with a YAML front matter', async () => {
    const { owner, workspace, project } = await setup()
    const [task] = await listTasks(db, owner.id, workspace.id, { projectId: project.id, limit: 1 })
    const note = (body: string, fields: Partial<{ kind: 'fact' | 'convention' | 'pitfall', taskId: string, replacesId: string }> = {}) =>
      createNote(db, owner.id, workspace.id, createNoteSchema.parse({ projectId: project.id, body, ...fields }))
    const day = (await note('One test file next to each service\nwith createTestUser', { kind: 'convention' })).createdAt.toISOString().slice(0, 10)
    await note('Amounts are stored in cents', { taskId: task!.id })
    const old = await note('The migration locks the tasks table', { kind: 'pitfall' })
    await note('The migration runs at night', { kind: 'pitfall', replacesId: old.id })
    const decision = (fields: object) => createDecision(db, owner.id, workspace.id, createDecisionSchema.parse({ projectId: project.id, ...fields }))
    const kept = await decision({ title: 'PostgreSQL\n  only', context: 'One database to run', decision: 'No Redis', decidedOn: '2026-11-01', deciderId: owner.id, status: 'accepted', taskIds: [task!.id] })
    await decision({ title: 'Redis for the cache', supersededById: kept.id })

    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-11-29T12:00:00Z') })
    const { key, files } = await exportMemory(db, owner.id, workspace.id, project.id).finally(() => vi.useRealTimers())
    const content = Object.fromEntries(files.map(file => [file.path, file.content]))

    expect(key).toBe('BAL')
    expect(Object.keys(content)).toEqual(['conventions.md', 'notes.md', 'decisions.md'])
    expect(content['conventions.md']).toBe(`---\nproject: "BAL"\nname: "Balise"\ntype: conventions\nexported: 2026-11-29\nsource: balise\n---\n\n# Balise conventions\n\n- One test file next to each service\n  with createTestUser (Test · ${day})\n`)
    expect(content['notes.md']).toContain(`## Facts\n\n- Amounts are stored in cents (${task!.ref} · Test · ${day})\n\n## Pitfalls\n\n- The migration runs at night (Test · ${day})\n`)
    expect(content['notes.md']).not.toContain('locks')
    expect(content['decisions.md']).toContain(`# Balise decisions\n\n## PostgreSQL only\n\naccepted · 2026-11-01 · Test · ${task!.ref}\n\n### Context\n\nOne database to run\n\n### Decision\n\nNo Redis\n`)
    expect(content['decisions.md']).not.toContain('Redis for the cache')
  })

  it('exports an empty memory', async () => {
    const { owner, workspace, project } = await setup()

    const { files } = await exportMemory(db, owner.id, workspace.id, project.id)

    expect(files.map(file => file.content.endsWith('None yet.\n'))).toEqual([true, true, true])
  })

  it('refuses a project from another workspace', async () => {
    const { project } = await setup()
    const other = await createTestUser(db)
    const otherWorkspace = await createTestWorkspace(db, other.id)
    const outsider = await addTestMember(db, otherWorkspace.id, 'viewer')

    await expect(exportRoadmapMarkdown(db, outsider.id, otherWorkspace.id, project.id)).rejects.toMatchObject({ status: 404 })
    await expect(exportMemory(db, outsider.id, otherWorkspace.id, project.id)).rejects.toMatchObject({ status: 404 })
  })
})
