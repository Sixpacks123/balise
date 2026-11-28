import * as z from 'zod'

export const taskRelationSchema = z.object({
  taskId: z.uuid()
})

export const taskRelationParamsSchema = z.object({
  workspaceId: z.uuid(),
  taskId: z.uuid(),
  otherId: z.uuid()
})

export const similarTasksQuerySchema = z.object({
  title: z.string().trim().min(1).max(300)
})
