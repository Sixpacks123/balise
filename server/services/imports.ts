import { and, eq, inArray, sql } from 'drizzle-orm'
import { createError } from 'nuxt/server'
import * as z from 'zod'
import { importFields, type ImportField, type ImportSource, type TaskImport } from '#shared/schemas/imports'
import type { TaskPriority, TaskStatus } from '#shared/schemas/tasks'
import type { Db } from '../db'
import { labels, members, users } from '../db/schema'
import { parseCsv } from '../utils/csv'
import { getProjectRole, requireProjectRole } from './access'
import { logActivity } from './activity'
import { insertTask } from './tasks'

export const importMaxTasks = 2000

/** Header of each field in the CSV exports, matched without case. The template of the generic CSV uses the same. */
const columnsOf: Record<Exclude<ImportSource, 'trello'>, Record<ImportField, string>> = {
  csv: { title: 'Title', description: 'Description', status: 'Status', priority: 'Priority', assignee: 'Assignee', dueDate: 'Due date', labels: 'Labels' },
  jira: { title: 'Summary', description: 'Description', status: 'Status', priority: 'Priority', assignee: 'Assignee', dueDate: 'Due date', labels: 'Labels' },
  plane: { title: 'Name', description: 'Description', status: 'State', priority: 'Priority', assignee: 'Assignee', dueDate: 'Target Date', labels: 'Labels' }
}

const statusAliases: Record<string, TaskStatus> = {
  backlog: 'backlog',
  todo: 'todo',
  open: 'todo',
  new: 'todo',
  inprogress: 'in_progress',
  doing: 'in_progress',
  started: 'in_progress',
  inreview: 'in_review',
  review: 'in_review',
  codereview: 'in_review',
  done: 'done',
  closed: 'done',
  resolved: 'done',
  completed: 'done',
  canceled: 'canceled',
  cancelled: 'canceled',
  wontdo: 'canceled'
}

const priorityAliases: Record<string, TaskPriority> = {
  none: 'none',
  nopriority: 'none',
  lowest: 'low',
  low: 'low',
  minor: 'low',
  trivial: 'low',
  medium: 'medium',
  normal: 'medium',
  high: 'high',
  major: 'high',
  highest: 'urgent',
  urgent: 'urgent',
  critical: 'urgent',
  blocker: 'urgent'
}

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

type Source = { headers: string[], columns: Record<ImportField, string | null> | null, rows: SourceRow[], ignored: number }

const normalize = (value: string) => value.toLowerCase().replace(/[^a-z]/g, '')

function splitLabels(value: string) {
  return value.split(/[,;]/).map(label => label.trim()).filter(Boolean)
}

function fromCsv(input: TaskImport, preset: Record<ImportField, string>): Source {
  const [headers = [], ...lines] = parseCsv(input.content)
  const find = (name: string | null | undefined) => headers.find(header => !!name && header.trim().toLowerCase() === name.trim().toLowerCase()) ?? null
  const columns = Object.fromEntries(importFields.map(field => [field, find(field in input.columns ? input.columns[field] : preset[field])])) as Record<ImportField, string | null>
  // Jira repeats the Labels column, one label per cell.
  const indexes = (field: ImportField) => headers.flatMap((header, i) => header === columns[field] ? [i] : [])
  const at = Object.fromEntries(importFields.map(field => [field, indexes(field)])) as Record<ImportField, number[]>
  const cell = (cells: string[], field: ImportField) => at[field].length ? (cells[at[field][0]!] ?? '').trim() : ''

  const rows = lines.flatMap((cells, i) => cells.some(value => value.trim())
    ? [{
        row: i + 2,
        title: cell(cells, 'title'),
        description: cell(cells, 'description'),
        status: cell(cells, 'status'),
        priority: cell(cells, 'priority'),
        assignee: cell(cells, 'assignee'),
        dueDate: cell(cells, 'dueDate'),
        labels: at.labels.flatMap(index => splitLabels(cells[index] ?? ''))
      }]
    : [])
  return { headers, columns, rows, ignored: 0 }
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
  const lists = new Map(board.lists.filter(list => !list.closed).map(list => [list.id, list.name]))
  const labelNames = new Map(board.labels.map(label => [label.id, label.name || label.color || '']))
  const cards = board.cards.filter(card => !card.closed && lists.has(card.idList))
  const rows = cards.map((card, i) => ({
    row: i + 1,
    title: card.name.trim(),
    description: card.desc,
    status: lists.get(card.idList)!,
    priority: '',
    assignee: '',
    dueDate: card.due ?? '',
    labels: card.idLabels.map(id => labelNames.get(id) ?? '').filter(Boolean)
  }))
  return { headers: [], columns: null, rows, ignored: board.cards.length - cards.length }
}

/** Balise value of each value found in the file: the one chosen, else the one guessed from its name. */
function mapValues<T extends string>(values: string[], chosen: Record<string, T>, aliases: Record<string, T>, fallback: T) {
  const found = [...new Set(values.filter(Boolean))]
  return Object.fromEntries(found.map(value => [value, chosen[value] ?? aliases[normalize(value)] ?? fallback])) as Record<string, T>
}

/** ISO dates and datetimes (Trello, Plane, the template), and the d/MMM/yy of Jira. */
function parseDate(value: string) {
  const iso = /^\d{4}-\d{2}-\d{2}/.exec(value)?.[0]
  const jira = /^(\d{1,2})\/([a-z]{3})\/(\d{2}|\d{4})\b/i.exec(value)
  const month = jira ? months.indexOf(jira[2]!.toLowerCase()) + 1 : 0
  const date = iso ?? (month ? `${jira![3]!.padStart(4, '20')}-${String(month).padStart(2, '0')}-${jira![1]!.padStart(2, '0')}` : '')
  return z.iso.date().safeParse(date).success ? date : null
}

/** Users of the workspace with access to the project, by email in lower case. */
async function findAssignees(db: Db, workspaceId: string, projectId: string, emails: string[]) {
  if (!emails.length) {
    return new Map<string, string>()
  }
  const rows = await db
    .select({ userId: users.id, email: users.email })
    .from(members)
    .innerJoin(users, eq(users.id, members.userId))
    .where(and(eq(members.workspaceId, workspaceId), inArray(sql`lower(${users.email})`, emails)))
  const allowed = []
  for (const row of rows) {
    if (await getProjectRole(db, workspaceId, projectId, row.userId)) {
      allowed.push([row.email.toLowerCase(), row.userId] as const)
    }
  }
  return new Map(allowed)
}

async function planImport(db: Db, workspaceId: string, projectId: string, input: TaskImport, maxBytes: number) {
  if (Buffer.byteLength(input.content) > maxBytes) {
    throw createError({ status: 413, message: `The file is larger than ${Math.floor(maxBytes / 1_000_000)} MB` })
  }
  const source = input.source === 'trello' ? fromTrello(input.content) : fromCsv(input, columnsOf[input.source])
  if (source.rows.length > importMaxTasks) {
    throw createError({ status: 400, message: `An import is limited to ${importMaxTasks} tasks` })
  }
  const statuses = mapValues(source.rows.map(row => row.status), input.statuses, statusAliases, 'todo')
  const priorities = mapValues(source.rows.map(row => row.priority), input.priorities, priorityAliases, 'none')
  const emails = [...new Set(source.rows.map(row => row.assignee.toLowerCase()).filter(Boolean))]
  const assignees = await findAssignees(db, workspaceId, projectId, emails)
  const existing = await db.select({ id: labels.id, name: labels.name }).from(labels).where(eq(labels.workspaceId, workspaceId))
  const labelIds = new Map(existing.map(label => [label.name.toLowerCase(), label.id]))
  const newLabels = new Map<string, string>()

  const rows = source.rows.map((row) => {
    const errors: string[] = []
    const warnings: string[] = []
    if (!row.title) errors.push('missingTitle')
    if (row.title.length > 300) errors.push('titleTooLong')
    if (row.description.length > 20000) errors.push('descriptionTooLong')
    const assigneeId = assignees.get(row.assignee.toLowerCase()) ?? null
    if (row.assignee && !assigneeId) warnings.push('unknownAssignee')
    const dueDate = row.dueDate ? parseDate(row.dueDate) : null
    if (row.dueDate && !dueDate) warnings.push('invalidDueDate')
    const names = [...new Map(row.labels.map(name => [name.toLowerCase(), name])).values()]
    if (names.some(name => name.length > 50)) warnings.push('labelTooLong')
    const kept = names.filter(name => name.length <= 50)
    if (kept.length > 20) warnings.push('tooManyLabels')
    const rowLabels = kept.slice(0, 20)
    if (!errors.length) {
      for (const name of rowLabels) {
        if (!labelIds.has(name.toLowerCase()) && !newLabels.has(name.toLowerCase())) newLabels.set(name.toLowerCase(), name)
      }
    }
    return {
      row: row.row,
      title: row.title,
      description: row.description,
      status: statuses[row.status] ?? 'todo',
      priority: priorities[row.priority] ?? 'none',
      assignee: row.assignee || null,
      assigneeId,
      dueDate,
      labels: rowLabels,
      errors,
      warnings
    }
  })
  return { headers: source.headers, columns: source.columns, statuses, priorities, ignored: source.ignored, labelIds, newLabels: [...newLabels.values()], rows }
}

/** What an import would create, without writing anything. For project admins. */
export async function previewImport(db: Db, actorId: string, workspaceId: string, projectId: string, input: TaskImport, maxBytes: number) {
  await requireProjectRole(db, workspaceId, projectId, actorId, 'admin')
  const { headers, columns, statuses, priorities, ignored, newLabels, rows } = await planImport(db, workspaceId, projectId, input, maxBytes)
  return {
    headers,
    columns,
    statuses,
    priorities,
    ignored,
    newLabels,
    rows: rows.map(row => ({ row: row.row, title: row.title, status: row.status, priority: row.priority, assignee: row.assignee, dueDate: row.dueDate, labels: row.labels, errors: row.errors, warnings: row.warnings }))
  }
}

/** Creates the tasks of the rows without errors, and their missing labels, in one transaction. */
export async function importTasks(db: Db, actorId: string, workspaceId: string, projectId: string, input: TaskImport, maxBytes: number) {
  await requireProjectRole(db, workspaceId, projectId, actorId, 'admin')
  const { labelIds, newLabels, rows } = await planImport(db, workspaceId, projectId, input, maxBytes)
  const valid = rows.filter(row => !row.errors.length)
  if (!valid.length) {
    throw createError({ status: 400, message: 'No task to import' })
  }
  return db.transaction(async (tx) => {
    if (newLabels.length) {
      const created = await tx.insert(labels).values(newLabels.map(name => ({ workspaceId, name, color: 'neutral' as const }))).returning({ id: labels.id, name: labels.name })
      for (const label of created) {
        labelIds.set(label.name.toLowerCase(), label.id)
        await logActivity(tx, { workspaceId, actorId, entityType: 'label', entityId: label.id, action: 'created', data: { name: label.name } })
      }
    }
    for (const row of valid) {
      await insertTask(tx, actorId, workspaceId, {
        projectId,
        parentId: null,
        title: row.title,
        description: row.description,
        status: row.status,
        priority: row.priority,
        assigneeId: row.assigneeId,
        dueDate: row.dueDate,
        recurrence: null,
        labelIds: row.labels.map(name => labelIds.get(name.toLowerCase())!),
        milestoneId: null,
        cycleId: null,
        releaseIds: []
      })
    }
    return { created: valid.length, skipped: rows.length - valid.length }
  })
}
