import * as z from 'zod'
import { taskPriorities, taskStatuses } from './tasks'

export const importSources = ['csv', 'jira', 'plane', 'trello'] as const
export const importFields = ['title', 'description', 'status', 'priority', 'assignee', 'dueDate', 'labels'] as const
/** Problems that keep a row out of the import. */
export const importErrors = ['missingTitle', 'invalidTitle', 'invalidDescription'] as const
/** Problems that import the row without the value. */
export const importWarnings = ['unknownAssignee', 'invalidDueDate', 'invalidLabel', 'tooManyLabels'] as const

export const importMaxBytes = 5_000_000
/** The file travels as a JSON string, whose escaping may double its size. */
export const importMaxBodyBytes = importMaxBytes * 2
export const importMaxTasks = 2000
export const importMaxNewLabels = 100

export type ImportSource = typeof importSources[number]
export type ImportField = typeof importFields[number]
export type ImportError = typeof importErrors[number]
export type ImportWarning = typeof importWarnings[number]

const sourceValue = z.string().max(200)

export const taskImportSchema = z.object({
  source: z.enum(importSources),
  content: z.string().min(1).max(importMaxBytes),
  columns: z.partialRecord(z.enum(importFields), sourceValue.nullable()).default({})
    .describe('CSV header of each field, null to leave a field out. Missing fields use the columns of the source'),
  statuses: z.record(sourceValue, z.enum(taskStatuses)).default({}),
  priorities: z.record(sourceValue, z.enum(taskPriorities)).default({})
})

export type TaskImport = z.output<typeof taskImportSchema>
export type TaskImportInput = z.input<typeof taskImportSchema>
