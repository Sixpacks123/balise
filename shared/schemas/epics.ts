import * as z from 'zod'

export const epicStatuses = ['planned', 'in_progress', 'done', 'canceled'] as const

const title = z.string().trim().min(1).max(200)
const description = z.string().max(20000)

export const createEpicSchema = z.object({
  title,
  description: description.default(''),
  status: z.enum(epicStatuses).default('planned'),
  parentId: z.uuid().nullable().default(null)
})

export const updateEpicSchema = z.object({
  title: title.optional(),
  description: description.optional(),
  status: z.enum(epicStatuses).optional(),
  parentId: z.uuid().nullable().optional()
})

export const epicParamsSchema = z.object({
  workspaceId: z.uuid(),
  epicId: z.uuid()
})

export type EpicStatus = typeof epicStatuses[number]
export type CreateEpicInput = z.output<typeof createEpicSchema>
export type UpdateEpicInput = z.output<typeof updateEpicSchema>
