import * as z from 'zod'

export const taskStatuses = ['backlog', 'todo', 'in_progress', 'in_review', 'done', 'canceled'] as const
export const taskPriorities = ['none', 'low', 'medium', 'high', 'urgent'] as const
export const taskRecurrences = ['daily', 'weekly', 'monthly'] as const
export const labelColors = ['primary', 'secondary', 'success', 'info', 'warning', 'error', 'neutral'] as const

export type TaskStatus = typeof taskStatuses[number]
export type TaskPriority = typeof taskPriorities[number]
export type TaskRecurrence = typeof taskRecurrences[number]

export const taskStatusLabels: Record<TaskStatus, string> = {
  backlog: 'Backlog',
  todo: 'Todo',
  in_progress: 'In progress',
  in_review: 'In review',
  done: 'Done',
  canceled: 'Canceled'
}

export const taskPriorityLabels: Record<TaskPriority, string> = {
  none: 'No priority',
  low: 'Low',
  medium: 'Medium',
  high: 'High',
  urgent: 'Urgent'
}

export const taskRefPattern = /^([A-Z][A-Z0-9]{1,9})-(\d{1,9})$/

export const taskRefSchema = z.string().trim().toUpperCase().regex(taskRefPattern, 'Task reference looks like KEY-123')

/** Value of a custom field on a task: text, url, date, select option id and member id are strings. */
export type FieldValue = string | number | boolean | string[]

/** Custom field values of a task write, by field id; null clears a value. Checked against each field by the service. */
export const fieldValuesSchema = z.record(z.uuid(), z.union([z.string().max(2000), z.number().finite(), z.boolean(), z.array(z.string().max(40)).max(50)]).nullable())

export type FieldValues = z.output<typeof fieldValuesSchema>

const title = z.string().trim().min(1).max(300)
const description = z.string().max(20000)
const dueDate = z.iso.date().nullable()

export const createTaskSchema = z.object({
  projectId: z.uuid(),
  parentId: z.uuid().nullable().default(null),
  title,
  description: description.default(''),
  status: z.enum(taskStatuses).default('todo'),
  priority: z.enum(taskPriorities).default('none'),
  assigneeId: z.uuid().nullable().default(null),
  dueDate: dueDate.default(null),
  recurrence: z.enum(taskRecurrences).nullable().default(null),
  labelIds: z.array(z.uuid()).max(20).default([]),
  milestoneId: z.uuid().nullable().default(null),
  cycleId: z.uuid().nullable().default(null),
  epicId: z.uuid().nullable().optional(),
  releaseIds: z.array(z.uuid()).max(20).default([]),
  fields: fieldValuesSchema.optional()
})

export const updateTaskSchema = z.object({
  parentId: z.uuid().nullable().optional(),
  title: title.optional(),
  description: description.optional(),
  status: z.enum(taskStatuses).optional(),
  priority: z.enum(taskPriorities).optional(),
  assigneeId: z.uuid().nullable().optional(),
  dueDate: dueDate.optional(),
  recurrence: z.enum(taskRecurrences).nullable().optional(),
  labelIds: z.array(z.uuid()).max(20).optional(),
  milestoneId: z.uuid().nullable().optional(),
  cycleId: z.uuid().nullable().optional(),
  epicId: z.uuid().nullable().optional(),
  releaseIds: z.array(z.uuid()).max(20).optional(),
  blockedByIds: z.array(z.uuid()).max(50).optional(),
  position: z.number().finite().optional(),
  fields: fieldValuesSchema.optional(),
  overrideApproval: z.literal(true).optional().describe('Project admins: mark done although the approval is not granted')
})

const taskIds = z.array(z.uuid()).min(1).max(200)

export const bulkUpdateTasksSchema = z.object({
  taskIds,
  status: z.enum(taskStatuses).optional(),
  priority: z.enum(taskPriorities).optional(),
  assigneeId: z.uuid().nullable().optional(),
  milestoneId: z.uuid().nullable().optional(),
  addLabelIds: z.array(z.uuid()).max(20).default([]),
  removeLabelIds: z.array(z.uuid()).max(20).default([])
})

export const bulkDeleteTasksSchema = z.object({ taskIds })

const csv = <T extends z.ZodType>(item: T) => z.preprocess(
  value => typeof value === 'string' ? value.split(',').filter(Boolean) : value,
  z.array(item)
)

export const taskQuerySchema = z.object({
  projectId: z.uuid().optional(),
  parentId: z.uuid().optional(),
  status: csv(z.enum(taskStatuses)).optional(),
  assigneeId: z.uuid().optional(),
  labelId: z.uuid().optional(),
  milestoneId: z.uuid().optional(),
  cycleId: z.uuid().optional(),
  releaseId: z.uuid().optional(),
  dueFrom: z.iso.date().optional(),
  dueTo: z.iso.date().optional(),
  awaitingApproval: z.stringbool().optional().describe('Only tasks with a pending approval'),
  q: z.string().trim().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(500).default(200),
  offset: z.coerce.number().int().min(0).optional()
})

export const taskParamsSchema = z.object({
  workspaceId: z.uuid(),
  taskId: z.uuid()
})

export const createLabelSchema = z.object({
  name: z.string().trim().min(1).max(50),
  color: z.enum(labelColors).default('neutral')
})

/** Scope of a scoped label, as in GitLab: `area::front` is in scope `area`. A task keeps one label per scope. */
export function labelScope(name: string) {
  const index = name.lastIndexOf('::')
  return index > 0 ? name.slice(0, index) : null
}

export const labelParamsSchema = z.object({
  workspaceId: z.uuid(),
  labelId: z.uuid()
})

export const commentBodySchema = z.object({
  body: z.string().trim().min(1).max(20000)
})

export const commentParamsSchema = taskParamsSchema.extend({
  commentId: z.uuid()
})

const handoffItems = z.array(z.string().trim().min(1).max(500)).max(30).default([])

/** What the last person or agent who worked on a task leaves to the next one, written by them. */
export const handoffSchema = z.object({
  done: handoffItems.describe('What was done, one short line each'),
  files: handoffItems.describe('Files touched, one path each'),
  remaining: handoffItems.describe('What is left to do'),
  risks: handoffItems.describe('Pitfalls met, and points the reviewer should check')
})

export type CreateTaskInput = z.output<typeof createTaskSchema>
export type UpdateTaskInput = z.output<typeof updateTaskSchema>
export type BulkUpdateTasksInput = z.output<typeof bulkUpdateTasksSchema>
export type BulkTaskChanges = Omit<z.input<typeof bulkUpdateTasksSchema>, 'taskIds'>
export type TaskQuery = z.output<typeof taskQuerySchema>
export type HandoffInput = z.output<typeof handoffSchema>
export type CreateLabelInput = z.output<typeof createLabelSchema>

export const taskExportQuerySchema = taskQuerySchema.omit({ limit: true })

export const taskSelectionExportSchema = z.object({
  taskIds: z.array(z.uuid()).min(1).max(500),
  format: z.enum(['xlsx', 'md'])
})

export type TaskSelectionExport = z.output<typeof taskSelectionExportSchema>

export const roadmapExportQuerySchema = z.object({
  projectId: z.uuid(),
  format: z.enum(['md', 'docx']).default('md')
})

export function nextDueDate(from: string, recurrence: TaskRecurrence) {
  const [year, month, day] = from.split('-').map(Number) as [number, number, number]
  if (recurrence === 'monthly') {
    const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate()
    return new Date(Date.UTC(year, month, Math.min(day, lastDay))).toISOString().slice(0, 10)
  }
  return new Date(Date.UTC(year, month - 1, day + (recurrence === 'daily' ? 1 : 7))).toISOString().slice(0, 10)
}

export const createReminderSchema = z.object({
  remindAt: z.iso.datetime({ offset: true }).transform(value => new Date(value))
})

export const reminderParamsSchema = taskParamsSchema.extend({
  reminderId: z.uuid()
})
