import * as z from 'zod'
import { taskStatuses } from './tasks'

const name = z.string().trim().min(1).max(100)
const description = z.string().max(5000)
const optionalDate = z.iso.date().nullable()

export const createMilestoneSchema = z.object({
  projectId: z.uuid(),
  name,
  description: description.default(''),
  targetDate: optionalDate.default(null)
})

export const updateMilestoneSchema = z.object({
  name: name.optional(),
  description: description.optional(),
  targetDate: optionalDate.optional(),
  closed: z.boolean().optional()
})

const cycleDates = <T extends { startDate?: string, endDate?: string }>(value: T) => !value.startDate || !value.endDate || value.startDate <= value.endDate

export const createCycleSchema = z.object({
  projectId: z.uuid().nullable().describe('Project, or null for a cycle shared by every project of the workspace'),
  name,
  startDate: z.iso.date(),
  endDate: z.iso.date()
}).refine(cycleDates, { message: 'A cycle ends after it starts', path: ['endDate'] })

export const updateCycleSchema = z.object({
  name: name.optional(),
  startDate: z.iso.date().optional(),
  endDate: z.iso.date().optional()
}).refine(cycleDates, { message: 'A cycle ends after it starts', path: ['endDate'] })

export const createReleaseSchema = z.object({
  projectId: z.uuid(),
  name: name.describe('Version, e.g. v1.2.0'),
  description: description.default(''),
  targetDate: optionalDate.default(null)
})

export const updateReleaseSchema = z.object({
  name: name.optional(),
  description: description.optional(),
  targetDate: optionalDate.optional(),
  notes: z.string().max(50000).optional(),
  released: z.boolean().optional()
})

export const planningQuerySchema = z.object({
  projectId: z.uuid().optional()
})

export const taskFilterSchema = z.object({
  q: z.string().max(200).optional(),
  status: z.array(z.enum(taskStatuses)).optional(),
  /** Statuses of the project, for a saved filter of one project. */
  statusIds: z.array(z.uuid()).max(50).optional(),
  assigneeId: z.uuid().optional(),
  labelId: z.uuid().optional(),
  milestoneId: z.uuid().optional(),
  cycleId: z.uuid().optional(),
  releaseId: z.uuid().optional(),
  awaitingApproval: z.boolean().optional()
})

export const createSavedFilterSchema = z.object({
  projectId: z.uuid(),
  name: z.string().trim().min(1).max(60),
  filter: taskFilterSchema
})

export const releaseNotesLocales = ['en', 'fr'] as const

export const releaseNotesQuerySchema = z.object({
  locale: z.enum(releaseNotesLocales).default('en'),
  refs: z.stringbool().default(true)
})

export const planningParamsSchema = z.object({
  workspaceId: z.uuid(),
  id: z.uuid()
})

export type CreateMilestoneInput = z.output<typeof createMilestoneSchema>
export type UpdateMilestoneInput = z.output<typeof updateMilestoneSchema>
export type CreateCycleInput = z.output<typeof createCycleSchema>
export type UpdateCycleInput = z.output<typeof updateCycleSchema>
export type CreateReleaseInput = z.output<typeof createReleaseSchema>
export type ReleaseNotesOptions = z.output<typeof releaseNotesQuerySchema>
export type UpdateReleaseInput = z.output<typeof updateReleaseSchema>
export type TaskFilter = z.output<typeof taskFilterSchema>
export type CreateSavedFilterInput = z.output<typeof createSavedFilterSchema>
