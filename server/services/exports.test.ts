import { inflateRawSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import type { CreateTaskInput } from '#shared/schemas/tasks'
import { addTestMember, createTestUser, createTestWorkspace, useTestDb } from '../../test/db'
import { exportRoadmapDocx, exportRoadmapMarkdown, exportTasksXlsx } from './exports'
import { createField } from './fields'
import { createLabel } from './labels'
import { createMilestone, createRelease } from './planning'
import { createProject } from './projects'
import { createTask, listTasks, updateTask } from './tasks'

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

  it('adds the custom fields of the project as columns', async () => {
    const { owner, workspace, project } = await setup()
    const size = await createField(db, owner.id, workspace.id, project.id, { name: 'Size', type: 'select', options: [{ id: 'm', label: 'Medium' }] })
    const [task] = await listTasks(db, owner.id, workspace.id, { projectId: project.id, status: ['done'], limit: 1 })
    await updateTask(db, owner.id, workspace.id, task!.id, { fields: { [size.id]: 'm' } })

    const sheet = unzip(await exportTasksXlsx(db, owner.id, workspace.id, { projectId: project.id, status: ['done'] }))['xl/worksheets/sheet1.xml']!

    expect(sheet).toContain('<c r="M1" t="inlineStr" s="1"><is><t xml:space="preserve">Size</t>')
    expect(sheet).toContain('<c r="M2" t="inlineStr"><is><t xml:space="preserve">Medium</t>')
    expect(sheet).toContain('<autoFilter ref="A1:M2"/>')
  })

  it('refuses a project from another workspace', async () => {
    const { project } = await setup()
    const other = await createTestUser(db)
    const otherWorkspace = await createTestWorkspace(db, other.id)
    const outsider = await addTestMember(db, otherWorkspace.id, 'viewer')

    await expect(exportRoadmapMarkdown(db, outsider.id, otherWorkspace.id, project.id)).rejects.toMatchObject({ status: 404 })
  })
})
