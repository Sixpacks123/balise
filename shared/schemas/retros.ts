import * as z from 'zod'

export const retroColumns = ['good', 'improve', 'action'] as const

export type RetroColumn = typeof retroColumns[number]

const text = z.string().trim().min(1).max(2000)

export const createRetroCardSchema = z.object({
  column: z.enum(retroColumns),
  text
})

export const updateRetroCardSchema = z.object({
  column: z.enum(retroColumns).optional(),
  text: text.optional()
})

export const updateRetroSchema = z.object({
  hidden: z.boolean()
})

export const retroTaskSchema = z.object({
  projectId: z.uuid(),
  assigneeId: z.uuid().nullable().default(null),
  dueDate: z.iso.date().nullable().default(null)
})

export const retroCardParamsSchema = z.object({
  workspaceId: z.uuid(),
  cardId: z.uuid()
})

export type CreateRetroCardInput = z.output<typeof createRetroCardSchema>
export type UpdateRetroCardInput = z.output<typeof updateRetroCardSchema>
export type RetroTaskInput = z.output<typeof retroTaskSchema>
