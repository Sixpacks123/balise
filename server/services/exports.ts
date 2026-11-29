import { inArray } from 'drizzle-orm'
import type { NoteKind } from '#shared/schemas/memory'
import { taskPriorityLabels, taskStatusLabels, type TaskQuery, type TaskSelectionExport } from '#shared/schemas/tasks'
import type { Db } from '../db'
import { users } from '../db/schema'
import { escapeXml, zip } from '../utils/zip'
import { listLabels } from './labels'
import { listMembers } from './members'
import { listNotes } from './memory'
import { listCycles, listMilestones, listReleases } from './planning'
import { getProject, listProjects } from './projects'
import { listDecisions } from './registers'
import { listTasks, type Task } from './tasks'

const exportLimit = 10000

type Block = { type: 'h1' | 'h2' | 'h3' | 'p' | 'li', text: string }

type Progress = { total: number, done: number }

function progressText(progress: Progress) {
  return `${progress.done}/${progress.total} done`
}

function taskLine(task: Task) {
  return `${task.ref} ${task.title} (${taskStatusLabels[task.status]})`
}

function section(title: string, state: string | null, details: string[], description: string | null, items: Task[]): Block[] {
  return [
    { type: 'h3', text: state ? `${title} (${state})` : title },
    { type: 'p', text: details.join(' · ') },
    ...(description ? [{ type: 'p' as const, text: description }] : []),
    ...items.map(task => ({ type: 'li' as const, text: taskLine(task) }))
  ]
}

async function roadmapBlocks(db: Db, actorId: string, workspaceId: string, projectId: string): Promise<Block[]> {
  const project = await getProject(db, actorId, workspaceId, projectId)
  const [milestones, releases, cycles, tasks] = await Promise.all([
    listMilestones(db, actorId, workspaceId, projectId),
    listReleases(db, actorId, workspaceId, projectId),
    listCycles(db, actorId, workspaceId, projectId),
    listTasks(db, actorId, workspaceId, { projectId, limit: exportLimit })
  ])

  const blocks: Block[] = [
    { type: 'h1', text: `${project.name} roadmap` },
    { type: 'p', text: `Exported on ${new Date().toISOString().slice(0, 10)}` }
  ]
  if (milestones.length) {
    blocks.push({ type: 'h2', text: 'Milestones' })
    for (const m of milestones) {
      blocks.push(...section(m.name, m.closedAt ? 'closed' : null, [m.targetDate ?? 'No date', progressText(m.progress)], m.description, tasks.filter(t => t.milestoneId === m.id)))
    }
  }
  if (releases.length) {
    blocks.push({ type: 'h2', text: 'Releases' })
    for (const r of releases) {
      blocks.push(...section(r.name, r.releasedAt ? 'released' : null, [r.targetDate ?? 'No date', progressText(r.progress)], r.description, tasks.filter(t => t.releaseIds.includes(r.id))))
    }
  }
  if (cycles.length) {
    blocks.push({ type: 'h2', text: 'Cycles' })
    for (const c of cycles) {
      blocks.push(...section(c.name, null, [`${c.startDate} to ${c.endDate}`, progressText(c.progress)], null, tasks.filter(t => t.cycleId === c.id)))
    }
  }
  if (blocks.length === 2) {
    blocks.push({ type: 'p', text: 'No milestone, release or cycle yet.' })
  }
  return blocks
}

const markdownPrefix: Record<Block['type'], string> = { h1: '# ', h2: '## ', h3: '### ', p: '', li: '- ' }

export async function exportRoadmapMarkdown(db: Db, actorId: string, workspaceId: string, projectId: string) {
  const blocks = await roadmapBlocks(db, actorId, workspaceId, projectId)
  return blocks
    .map((block, i) => {
      const line = markdownPrefix[block.type] + block.text
      const next = blocks[i + 1]
      return block.type === 'li' && next?.type === 'li' ? `${line}\n` : `${line}\n\n`
    })
    .join('')
    .trimEnd() + '\n'
}

const docxStyle: Record<Block['type'], string> = { h1: 'Title', h2: 'Heading1', h3: 'Heading2', p: '', li: 'ListParagraph' }

function docxParagraph(block: Block) {
  const properties = docxStyle[block.type] ? `<w:pPr><w:pStyle w:val="${docxStyle[block.type]}"/></w:pPr>` : ''
  const text = block.type === 'li' ? `• ${block.text}` : block.text
  return `<w:p>${properties}<w:r><w:t xml:space="preserve">${escapeXml(text)}</w:t></w:r></w:p>`
}

const docxHeading = (id: string, name: string, size: number) =>
  `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="240" w:after="80"/></w:pPr><w:rPr><w:b/><w:sz w:val="${size}"/></w:rPr></w:style>`

export async function exportRoadmapDocx(db: Db, actorId: string, workspaceId: string, projectId: string) {
  const blocks = await roadmapBlocks(db, actorId, workspaceId, projectId)
  const ns = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"'
  return zip([
    {
      name: '[Content_Types].xml',
      content: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>'
    },
    {
      name: '_rels/.rels',
      content: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>'
    },
    {
      name: 'word/_rels/document.xml.rels',
      content: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>'
    },
    {
      name: 'word/styles.xml',
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles ${ns}><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:pPr><w:spacing w:after="80"/></w:pPr><w:rPr><w:sz w:val="22"/></w:rPr></w:style>${docxHeading('Title', 'Title', 40)}${docxHeading('Heading1', 'heading 1', 32)}${docxHeading('Heading2', 'heading 2', 26)}<w:style w:type="paragraph" w:styleId="ListParagraph"><w:name w:val="List Paragraph"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:after="0"/><w:ind w:left="360"/></w:pPr></w:style></w:styles>`
    },
    {
      name: 'word/document.xml',
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${ns}><w:body>${blocks.map(docxParagraph).join('')}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>`
    }
  ])
}

function xlsxCell(column: number, row: number, value: string, header: boolean) {
  const ref = `${String.fromCharCode(65 + column)}${row}`
  return `<c r="${ref}" t="inlineStr"${header ? ' s="1"' : ''}><is><t xml:space="preserve">${escapeXml(value)}</t></is></c>`
}

async function tasksXlsx(db: Db, actorId: string, workspaceId: string, tasks: Task[], projectId?: string) {
  const [members, labels, milestones, cycles, releases] = await Promise.all([
    listMembers(db, actorId, workspaceId),
    listLabels(db, actorId, workspaceId),
    listMilestones(db, actorId, workspaceId, projectId),
    listCycles(db, actorId, workspaceId, projectId),
    listReleases(db, actorId, workspaceId, projectId)
  ])
  const name = (list: { id: string, name: string }[], id: string | null) => list.find(item => item.id === id)?.name ?? ''

  const header = ['Ref', 'Title', 'Status', 'Priority', 'Assignee', 'Labels', 'Milestone', 'Cycle', 'Releases', 'Due', 'Created', 'Updated']
  const rows = tasks.map(task => [
    task.ref,
    task.title,
    taskStatusLabels[task.status],
    taskPriorityLabels[task.priority],
    members.find(m => m.userId === task.assigneeId)?.name ?? '',
    task.labelIds.map(id => name(labels, id)).join(', '),
    name(milestones, task.milestoneId),
    name(cycles, task.cycleId),
    task.releaseIds.map(id => name(releases, id)).join(', '),
    task.dueDate ?? '',
    task.createdAt.toISOString().slice(0, 10),
    task.updatedAt.toISOString().slice(0, 10)
  ])
  const sheetRows = [header, ...rows]
    .map((values, i) => `<row r="${i + 1}">${values.map((value, column) => xlsxCell(column, i + 1, value, i === 0)).join('')}</row>`)
    .join('')
  const widths = [12, 60, 14, 14, 20, 24, 20, 16, 20, 12, 12, 12]
  const cols = widths.map((width, i) => `<col min="${i + 1}" max="${i + 1}" width="${width}" customWidth="1"/>`).join('')
  const lastCell = `${String.fromCharCode(64 + header.length)}${rows.length + 1}`

  return zip([
    {
      name: '[Content_Types].xml',
      content: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>'
    },
    {
      name: '_rels/.rels',
      content: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'
    },
    {
      name: 'xl/workbook.xml',
      content: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Tasks" sheetId="1" r:id="rId1"/></sheets></workbook>'
    },
    {
      name: 'xl/_rels/workbook.xml.rels',
      content: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>'
    },
    {
      name: 'xl/styles.xml',
      content: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>'
    },
    {
      name: 'xl/worksheets/sheet1.xml',
      content: `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${cols}</cols><sheetData>${sheetRows}</sheetData><autoFilter ref="A1:${lastCell}"/></worksheet>`
    }
  ])
}

export async function exportTasksXlsx(db: Db, actorId: string, workspaceId: string, query: Omit<TaskQuery, 'limit'>) {
  const tasks = await listTasks(db, actorId, workspaceId, { ...query, limit: exportLimit })
  return tasksXlsx(db, actorId, workspaceId, tasks, query.projectId)
}

function markdownCell(value: string) {
  return value.replace(/\\/g, '\\\\').replace(/\|/g, '\\|').replace(/\s*\n\s*/g, ' ')
}

async function tasksMarkdown(db: Db, actorId: string, workspaceId: string, tasks: Task[], appUrl: string) {
  const [members, projects] = await Promise.all([
    listMembers(db, actorId, workspaceId),
    listProjects(db, actorId, workspaceId)
  ])
  const header = ['Ref', 'Title', 'Status', 'Priority', 'Assignee', 'Due', 'Project']
  const rows = tasks.map((task) => {
    const [key, number] = task.ref.split('-')
    const url = new URL(`/projects/${key}/tasks/${number}`, appUrl).toString()
    return [
      `[${task.ref}](${url})`,
      markdownCell(task.title),
      taskStatusLabels[task.status],
      taskPriorityLabels[task.priority],
      markdownCell(members.find(m => m.userId === task.assigneeId)?.name ?? ''),
      task.dueDate ?? '',
      markdownCell(projects.find(p => p.id === task.projectId)?.name ?? '')
    ]
  })
  return [header, header.map(() => '---'), ...rows].map(cells => `| ${cells.join(' | ')} |`).join('\n') + '\n'
}

/** Exports the given tasks, in the given order. Tasks the actor cannot see are left out. */
export async function exportSelectedTasks(db: Db, actorId: string, workspaceId: string, input: TaskSelectionExport, appUrl: string) {
  const found = await listTasks(db, actorId, workspaceId, { ids: input.taskIds, limit: input.taskIds.length })
  const tasks = input.taskIds.map(id => found.find(task => task.id === id)).filter(task => task !== undefined)
  return input.format === 'md'
    ? tasksMarkdown(db, actorId, workspaceId, tasks, appUrl)
    : tasksXlsx(db, actorId, workspaceId, tasks)
}

export type MemoryFile = { path: string, content: string }

type Note = Awaited<ReturnType<typeof listNotes>>[number]
type Decision = Awaited<ReturnType<typeof listDecisions>>[number]

const oneLine = (text: string) => text.replace(/\s+/g, ' ')

/** A Markdown file with a YAML front matter, readable as is by Obsidian. */
function memoryFile(project: { key: string, name: string }, type: string, sections: string[]): MemoryFile {
  const frontMatter = ['---', `project: ${JSON.stringify(project.key)}`, `name: ${JSON.stringify(project.name)}`, `type: ${type}`, `exported: ${new Date().toISOString().slice(0, 10)}`, 'source: balise', '---']
  return { path: `${type}.md`, content: [frontMatter.join('\n'), `# ${oneLine(project.name)} ${type}`, ...sections].join('\n\n') + '\n' }
}

function noteList(notes: Note[]) {
  if (!notes.length) {
    return 'None yet.'
  }
  return notes
    .map((note) => {
      const origin = [note.taskRef, note.authorName, note.createdAt.toISOString().slice(0, 10)].filter(Boolean).join(' · ')
      return `- ${note.body.replaceAll('\n', '\n  ')} (${origin})`
    })
    .join('\n')
}

function decisionSection(decision: Decision, deciders: { id: string, name: string }[]) {
  const details = [decision.status, decision.decidedOn, deciders.find(user => user.id === decision.deciderId)?.name, decision.tasks.map(task => task.ref).join(', ')]
  return [
    `## ${oneLine(decision.title)}`,
    details.filter(Boolean).join(' · '),
    ...(decision.context ? ['### Context', decision.context] : []),
    ...(decision.decision ? ['### Decision', decision.decision] : [])
  ].join('\n\n')
}

/** The current memory of a project: its conventions, its facts and pitfalls, and its decisions not superseded. */
export async function exportMemory(db: Db, actorId: string, workspaceId: string, projectId: string): Promise<{ key: string, files: MemoryFile[] }> {
  const [project, notes, decisions] = await Promise.all([
    getProject(db, actorId, workspaceId, projectId),
    listNotes(db, actorId, workspaceId, projectId),
    listDecisions(db, actorId, workspaceId, projectId)
  ])
  const ofKind = (kind: NoteKind) => noteList(notes.filter(note => note.kind === kind && !note.supersededById))
  const current = decisions.filter(decision => decision.status !== 'superseded')
  const deciderIds = [...new Set(current.flatMap(decision => decision.deciderId ?? []))]
  const deciders = deciderIds.length ? await db.select({ id: users.id, name: users.name }).from(users).where(inArray(users.id, deciderIds)) : []
  return {
    key: project.key,
    files: [
      memoryFile(project, 'conventions', [ofKind('convention')]),
      memoryFile(project, 'notes', ['## Facts', ofKind('fact'), '## Pitfalls', ofKind('pitfall')]),
      memoryFile(project, 'decisions', current.length ? current.map(decision => decisionSection(decision, deciders)) : ['None yet.'])
    ]
  }
}
