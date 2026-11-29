import * as z from 'zod'
import { taskPriorities, taskStatuses } from './tasks'

export const importSources = ['csv', 'jira', 'plane', 'trello'] as const
export const importFields = ['title', 'description', 'status', 'priority', 'assignee', 'dueDate', 'labels'] as const

export type ImportSource = typeof importSources[number]
export type ImportField = typeof importFields[number]

const sourceValue = z.string().max(200)

export const taskImportSchema = z.object({
  source: z.enum(importSources),
  content: z.string().min(1),
  columns: z.partialRecord(z.enum(importFields), sourceValue.nullable()).default({})
    .describe('CSV header of each field, null to leave a field out. Missing fields use the columns of the source'),
  statuses: z.record(sourceValue, z.enum(taskStatuses)).default({}),
  priorities: z.record(sourceValue, z.enum(taskPriorities)).default({})
})

export type TaskImport = z.output<typeof taskImportSchema>
export type TaskImportInput = z.input<typeof taskImportSchema>
