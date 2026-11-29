import { randomUUID } from 'node:crypto'
import { and, eq, inArray } from 'drizzle-orm'
import { createError } from 'nuxt/server'
import * as z from 'zod'
import { importFields, importMaxNewLabels, importMaxTasks, type ImportError, type ImportField, type ImportSource, type ImportWarning, type TaskImport } from '#shared/schemas/imports'
import { createLabelSchema, createTaskSchema, taskMaxLabels, type TaskPriority, type TaskStatus } from '#shared/schemas/tasks'
import type { Db, Tx } from '../db'
import { activityLog, labels, projects, taskLabels, tasks } from '../db/schema'
import { parseCsv } from '../utils/csv'
import { projectReaders, requireProjectRole, requireRole } from './access'
import { publishEvent } from './activity'
import { findTwoWayLink, queueIssueCreation } from './gitlab-issues'
import { oneLabelPerScope, reserveTaskNumbers } from './tasks'

const previewRows = 100
const batchSize = 500
const finished: TaskStatus[] = ['done', 'canceled']

/** Header of each field in the CSV exports, matched without case. The template of the generic CSV uses the same. */
const columnsOf: Record<Exclude<ImportSource, 'trello'>, Record<ImportField, string>> = {
  csv: { title: 'Title', description: 'Description', status: 'Status', priority: 'Priority', assignee: 'Assignee', dueDate: 'Due date', labels: 'Labels' },
  jira: { title: 'Summary', description: 'Description', status: 'Status', priority: 'Priority', assignee: 'Assignee', dueDate: 'Due date', labels: 'Labels' },
  plane: { title: 'Name', description: 'Description', status: 'State', priority: 'Priority', assignee: 'Assignee', dueDate: 'Target Date', labels: 'Labels' }
}

const statusAliases = new Map<string, TaskStatus>([
  ['backlog', 'backlog'],
  ['todo', 'todo'],
  ['open', 'todo'],
  ['new', 'todo'],
  ['inprogress', 'in_progress'],
  ['doing', 'in_progress'],
  ['started', 'in_progress'],
  ['inreview', 'in_review'],
  ['review', 'in_review'],
  ['codereview', 'in_review'],
  ['done', 'done'],
  ['closed', 'done'],
  ['resolved', 'done'],
  ['completed', 'done'],
  ['canceled', 'canceled'],
  ['cancelled', 'canceled'],
  ['wontdo', 'canceled']
])

const priorityAliases = new Map<string, TaskPriority>([
  ['none', 'none'],
  ['nopriority', 'none'],
  ['lowest', 'low'],
  ['low', 'low'],
  ['minor', 'low'],
  ['trivial', 'low'],
  ['medium', 'medium'],
  ['normal', 'medium'],
  ['high', 'high'],
  ['major', 'high'],
  ['highest', 'urgent'],
  ['urgent', 'urgent'],
  ['critical', 'urgent'],
  ['blocker', 'urgent']
])

const months = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']

const trelloBoardSchema = z.object({
  lists: z.array(z.object({ id: z.string(), name: z.string(), closed: z.boolean() })),
  labels: z.array(z.object({ id: z.string(), name: z.string(), color: z.string().nullable() })),
  cards: z.array(z.object({
    name: z.string(),
    desc: z.string(),
    idList: z.string(),
    idLabels: z.array(z.string()),
    due: z.string().nullable(),
    closed: z.boolean()
  }))
})

type SourceRow = { row: number, title: string, description: string, status: string, priority: string, assignee: string, dueDate: string, labels: string[] }

/** dayFirst: dates like 05/12/2026 are read as 5 December, in a CSV saved with `;` by a French spreadsheet. */
type Source = { headers: string[], columns: Record<ImportField, string | null> | null, rows: SourceRow[], ignored: number, dayFirst: boolean }

const normalize = (value: string) => value.toLowerCase().replace(/[^a-z]/g, '')

function splitLabels(value: string) {
  return value.split(/[,;]/).map(label => label.trim()).filter(Boolean)
}

function fromCsv(content: string, chosen: TaskImport['columns'], preset: Record<ImportField, string>): Source {
  const { rows: [headers = [], ...lines], delimiter } = parseCsv(content)
  const columns = Object.fromEntries(importFields.map((field) => {
    const name = (Object.hasOwn(chosen, field) ? chosen[field] : preset[field])?.trim().toLowerCase()
    return [field, headers.find(header => header.trim().toLowerCase() === name) ?? null]
  })) as Record<ImportField, string | null>
  // Jira repeats the Labels column, one label per cell.
  const indexes = new Map(importFields.map(field => [field, headers.flatMap((header, i) => header === columns[field] ? [i] : [])]))
  const valuesOf = (cells: string[], field: ImportField) => indexes.get(field)!.map(i => (cells[i] ?? '').trim())
  const valueOf = (cells: string[], field: ImportField) => valuesOf(cells, field)[0] ?? ''

  const rows = lines.flatMap((cells, i) => cells.some(value => value.trim())
    ? [{
        row: i + 2,
        title: valueOf(cells, 'title'),
        description: valueOf(cells, 'description'),
        status: valueOf(cells, 'status'),
        priority: valueOf(cells, 'priority'),
        assignee: valueOf(cells, 'assignee'),
        dueDate: valueOf(cells, 'dueDate'),
        labels: valuesOf(cells, 'labels').flatMap(splitLabels)
      }]
    : [])
  return { headers, columns, rows, ignored: 0, dayFirst: delimiter === ';' }
}

function fromTrello(content: string): Source {
  let json: unknown
  try {
    json = JSON.parse(content)
  } catch {
    throw createError({ status: 400, message: 'The file is not JSON' })
  }
  const parsed = trelloBoardSchema.safeParse(json)
  if (!parsed.success) {
    throw createError({ status: 400, message: 'The file is not the JSON export of a Trello board' })
  }
  const board = parsed.data
  const lists = new Map(board.lists.filter(list => !list.closed).map(list => [list.id, list.name.trim()]))
  const labelNames = new Map(board.labels.map(label => [label.id, label.name.trim() || label.color || '']))
  const cards = board.cards.filter(card => !card.closed && lists.has(card.idList))
  const rows = cards.map((card, i) => ({
    row: i + 1,
    title: card.name.trim(),
    description: card.desc.trim(),
    status: lists.get(card.idList)!,
    priority: '',
    assignee: '',
    dueDate: card.due ?? '',
    labels: card.idLabels.map(id => labelNames.get(id) ?? '').filter(Boolean)
  }))
  return { headers: [], columns: null, rows, ignored: board.cards.length - cards.length, dayFirst: false }
}

/** Balise value of each value found in the file: the one chosen, else the one guessed from its name. */
function mapValues<T extends string>(values: string[], chosen: Record<string, T>, aliases: Map<string, T>, fallback: T) {
  const found = [...new Set(values.filter(Boolean))]
  return new Map(found.map(value => [value, Object.hasOwn(chosen, value) ? chosen[value]! : aliases.get(normalize(value)) ?? fallback]))
}

const toDate = (year: string, month: number, day: string) => `${year.padStart(4, '20')}-${String(month).padStart(2, '0')}-${day.padStart(2, '0')}`

/** ISO dates and datetimes, the day of a datetime being the one written. */
const isoDate = (value: string) => /^\d{4}-\d{2}-\d{2}/.exec(value)?.[0]

/** 15/Dec/26, the default of Jira in English. */
function jiraDate(value: string) {
  const match = /^(\d{1,2})\/([a-z]{3})\/(\d{2}|\d{4})\b/i.exec(value)
  const month = match ? months.indexOf(match[2]!.toLowerCase()) + 1 : 0
  return month ? toDate(match![3]!, month, match![1]!) : undefined
}

function dayFirstDate(value: string) {
  const match = /^(\d{1,2})\/(\d{1,2})\/(\d{4})\b/.exec(value)
  return match ? toDate(match[3]!, Number(match[2]), match[1]!) : undefined
}

function parseDate(value: string, dayFirst: boolean) {
  const date = isoDate(value) ?? jiraDate(value) ?? (dayFirst ? dayFirstDate(value) : undefined)
  return date && z.iso.date().safeParse(date).success ? date : null
}

/** Finds a member who can see the project by email, else by name when only one member has it. */
async function assigneeFinder(db: Db, workspaceId: string, projectId: string, needed: boolean) {
  const readers = needed ? await projectReaders(db, workspaceId, projectId) : []
  const byEmail = new Map(readers.map(reader => [reader.email.toLowerCase(), reader.userId]))
  const byName = new Map<string, string | null>()
  for (const reader of readers) {
    const name = reader.name.toLowerCase()
    byName.set(name, byName.has(name) ? null : reader.userId)
  }
  return (value: string) => byEmail.get(value.toLowerCase()) ?? byName.get(value.toLowerCase()) ?? null
}

async function planImport(db: Db, workspaceId: string, projectId: string, input: TaskImport) {
  const [project] = await db.select({ archivedAt: projects.archivedAt }).from(projects).where(and(eq(projects.workspaceId, workspaceId), eq(projects.id, projectId)))
  if (project?.archivedAt) {
    throw createError({ status: 409, message: 'The project is archived' })
  }
  const content = input.content.replaceAll('\u0000', '')
  const source = input.source === 'trello' ? fromTrello(content) : fromCsv(content, input.columns, columnsOf[input.source])
  if (source.rows.length > importMaxTasks) {
    throw createError({ status: 400, message: `An import is limited to ${importMaxTasks} tasks` })
  }
  const statuses = mapValues(source.rows.map(row => row.status), input.statuses, statusAliases, 'todo')
  const priorities = mapValues(source.rows.map(row => row.priority), input.priorities, priorityAliases, 'none')
  const findAssignee = await assigneeFinder(db, workspaceId, projectId, source.rows.some(row => row.assignee))
  const existing = await db.select({ id: labels.id, name: labels.name }).from(labels).where(eq(labels.workspaceId, workspaceId))
  const labelIds = new Map(existing.map(label => [label.name.toLowerCase(), label.id]))
  const newLabels = new Map<string, string>()

  const rows = source.rows.map((row) => {
    const errors: ImportError[] = []
    const warnings: ImportWarning[] = []
    const title = createTaskSchema.shape.title.safeParse(row.title)
    if (!row.title) errors.push('missingTitle')
    else if (!title.success) errors.push('invalidTitle')
    if (!createTaskSchema.shape.description.safeParse(row.description).success) errors.push('invalidDescription')
    const assigneeId = row.assignee ? findAssignee(row.assignee) : null
    if (row.assignee && !assigneeId) warnings.push('unknownAssignee')
    const dueDate = row.dueDate ? parseDate(row.dueDate, source.dayFirst) : null
    if (row.dueDate && !dueDate) warnings.push('invalidDueDate')
    const names = [...new Map(row.labels.map(name => [name.toLowerCase(), name])).values()]
    const valid = names.filter(name => createLabelSchema.shape.name.safeParse(name).success)
    if (valid.length < names.length) warnings.push('invalidLabel')
    if (valid.length > taskMaxLabels) warnings.push('tooManyLabels')
    const rowLabels = oneLabelPerScope(valid.slice(0, taskMaxLabels).map(name => ({ name }))).map(label => label.name)
    if (!errors.length) {
      for (const name of rowLabels) {
        if (!labelIds.has(name.toLowerCase()) && !newLabels.has(name.toLowerCase())) newLabels.set(name.toLowerCase(), name)
      }
    }
    return {
      row: row.row,
      title: title.data ?? row.title,
      description: row.description,
      status: statuses.get(row.status) ?? 'todo',
      priority: priorities.get(row.priority) ?? 'none',
      assignee: row.assignee || null,
      assigneeId,
      dueDate,
      labels: rowLabels,
      errors,
      warnings
    }
  })
  if (newLabels.size > importMaxNewLabels) {
    throw createError({ status: 400, message: `An import creates at most ${importMaxNewLabels} labels, this one would create ${newLabels.size}` })
  }
  const importable = rows.filter(row => !row.errors.length)
  const link = await findTwoWayLink(db, workspaceId, projectId)
  const gitlabIssues = link ? importable.filter(row => !finished.includes(row.status)).length : 0
  return { source, statuses, priorities, labelIds, newLabels: [...newLabels.values()], rows, importable, gitlabIssues }
}

/** What an import would create, without writing anything: the first rows, those with a problem first. For project admins. */
export async function previewImport(db: Db, actorId: string, workspaceId: string, projectId: string, input: TaskImport) {
  await requireProjectRole(db, workspaceId, projectId, actorId, 'admin')
  const plan = await planImport(db, workspaceId, projectId, input)
  const hasProblem = (row: typeof plan.rows[number]) => row.errors.length > 0 || row.warnings.length > 0
  const withProblems = plan.rows.filter(hasProblem)
  const shown = [...withProblems, ...plan.rows.filter(row => !hasProblem(row))].slice(0, previewRows)
  return {
    headers: plan.source.headers,
    columns: plan.source.columns,
    statuses: Object.fromEntries(plan.statuses),
    priorities: Object.fromEntries(plan.priorities),
    newLabels: plan.newLabels,
    counts: { rows: plan.rows.length, importable: plan.importable.length, withProblems: withProblems.length, ignored: plan.source.ignored, gitlabIssues: plan.gitlabIssues },
    rows: shown.map(row => ({ row: row.row, title: row.title, status: row.status, priority: row.priority, assignee: row.assignee, dueDate: row.dueDate, labels: row.labels, errors: row.errors, warnings: row.warnings }))
  }
}

function batches<T>(items: T[]) {
  return Array.from({ length: Math.ceil(items.length / batchSize) }, (_, i) => items.slice(i * batchSize, (i + 1) * batchSize))
}

/** One real-time event for the whole import, so that each list refreshes once. */
function publishImport(tx: Tx, workspaceId: string, actorId: string, entityType: string, entityId: string) {
  return publishEvent(tx, workspaceId, { id: randomUUID(), entityType, entityId, action: 'imported', actorId, createdAt: new Date() })
}

/** Creates the labels not found by name, then returns the id of every label by its name in lower case. */
async function createLabels(tx: Tx, actorId: string, workspaceId: string, names: string[], labelIds: Map<string, string>) {
  if (!names.length) {
    return labelIds
  }
  const created = await tx.insert(labels).values(names.map(name => ({ workspaceId, name, color: 'neutral' as const }))).onConflictDoNothing().returning({ id: labels.id, name: labels.name })
  if (created.length) {
    await tx.insert(activityLog).values(created.map(label => ({ workspaceId, actorId, entityType: 'label', entityId: label.id, action: 'created', data: { name: label.name } })))
    await publishImport(tx, workspaceId, actorId, 'label', created[0]!.id)
  }
  const found = await tx.select({ id: labels.id, name: labels.name }).from(labels).where(and(eq(labels.workspaceId, workspaceId), inArray(labels.name, names)))
  for (const label of found) {
    labelIds.set(label.name.toLowerCase(), label.id)
  }
  return labelIds
}

/**
 * Creates the tasks of the rows without errors in one transaction, by batches, with their missing labels.
 * Each task has its entry in the activity log, and its GitLab issue unless it is already finished.
 */
export async function importTasks(db: Db, actorId: string, workspaceId: string, projectId: string, input: TaskImport) {
  await requireProjectRole(db, workspaceId, projectId, actorId, 'admin')
  const plan = await planImport(db, workspaceId, projectId, input)
  if (!plan.importable.length) {
    throw createError({ status: 400, message: 'No task to import' })
  }
  if (plan.newLabels.length) {
    await requireRole(db, workspaceId, actorId, 'member')
  }
  return db.transaction(async (tx) => {
    const labelIds = await createLabels(tx, actorId, workspaceId, plan.newLabels, plan.labelIds)
    const { key, first } = await reserveTaskNumbers(tx, workspaceId, projectId, plan.importable.length)
    for (const batch of batches(plan.importable.map((row, i) => ({ row, number: first + i })))) {
      const inserted = await tx
        .insert(tasks)
        .values(batch.map(({ row, number }) => ({
          workspaceId,
          projectId,
          number,
          position: number,
          title: row.title,
          description: row.description,
          status: row.status,
          priority: row.priority,
          assigneeId: row.assigneeId,
          dueDate: row.dueDate,
          createdById: actorId
        })))
        .returning({ id: tasks.id, number: tasks.number })
      const rowOf = new Map(batch.map(({ row, number }) => [number, row]))
      const created = inserted.map(task => ({ ...task, row: rowOf.get(task.number)! }))
      const links = created.flatMap(task => task.row.labels.map(name => ({ workspaceId, taskId: task.id, labelId: labelIds.get(name.toLowerCase())! })))
      if (links.length) {
        await tx.insert(taskLabels).values(links)
      }
      await tx.insert(activityLog).values(created.map(task => ({ workspaceId, actorId, entityType: 'task', entityId: task.id, action: 'created', data: { ref: `${key}-${task.number}`, title: task.row.title } })))
      await queueIssueCreation(tx, workspaceId, projectId, created.filter(task => !finished.includes(task.row.status)).map(task => task.id))
    }
    await publishImport(tx, workspaceId, actorId, 'task', projectId)
    return { created: plan.importable.length, skipped: plan.rows.length - plan.importable.length }
  })
}
