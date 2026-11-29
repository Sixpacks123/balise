import * as z from 'zod'
import { tableLayoutSchema } from './layouts'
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
  assigneeId: z.uuid().optional(),
  labelId: z.uuid().optional(),
  milestoneId: z.uuid().optional(),
  cycleId: z.uuid().optional(),
  releaseId: z.uuid().optional(),
  awaitingApproval: z.boolean().optional()
})

export const viewScopes = ['personal', 'shared'] as const
export const viewDisplays = ['list', 'board'] as const
export const viewSortColumns = ['ref', 'status', 'priority', 'dueDate'] as const

export const viewSortSchema = z.object({
  column: z.enum(viewSortColumns),
  desc: z.boolean()
})

/** projectId only narrows a view of every project. */
export const viewFilterSchema = taskFilterSchema.extend({ projectId: z.uuid().optional() })

const viewFields = {
  name: z.string().trim().min(1).max(60),
  scope: z.enum(viewScopes).describe('personal: only its author sees it; shared: every member of the workspace'),
  display: z.enum(viewDisplays),
  filter: viewFilterSchema,
  /** Null keeps the default order. */
  sort: viewSortSchema.nullable(),
  /** Null keeps each viewer's own columns. */
  layout: tableLayoutSchema.nullable()
}

export const createSavedFilterSchema = z.object({
  projectId: z.uuid().nullable().describe('Project, or null for a view of every project'),
  ...viewFields,
  scope: viewFields.scope.default('personal'),
  display: viewFields.display.default('list'),
  sort: viewFields.sort.default(null),
  layout: viewFields.layout.default(null)
})

export const updateSavedFilterSchema = z.object(viewFields).partial()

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
export type ViewFilter = z.output<typeof viewFilterSchema>
export type ViewScope = typeof viewScopes[number]
export type ViewDisplay = typeof viewDisplays[number]
export type ViewSort = z.output<typeof viewSortSchema>
export type CreateSavedFilterInput = z.output<typeof createSavedFilterSchema>
export type UpdateSavedFilterInput = z.output<typeof updateSavedFilterSchema>
