import * as z from 'zod'
import { taskPriorities, taskStatuses } from './tasks'

export const intakeStatuses = ['pending', 'accepted', 'declined'] as const
export type IntakeStatus = typeof intakeStatuses[number]

export const createIntakeRequestSchema = z.object({
  title: z.string().trim().min(1).max(300),
  description: z.string().max(20000).default('')
})

export const intakeQuerySchema = z.object({
  status: z.enum(intakeStatuses).default('pending')
})

export const intakeParamsSchema = z.object({
  workspaceId: z.uuid(),
  requestId: z.uuid()
})

export const acceptIntakeRequestSchema = z.object({
  projectId: z.uuid(),
  status: z.enum(taskStatuses).default('backlog'),
  priority: z.enum(taskPriorities).default('none'),
  assigneeId: z.uuid().nullable().default(null)
})

export type CreateIntakeRequestInput = z.output<typeof createIntakeRequestSchema>
export type AcceptIntakeRequestInput = z.output<typeof acceptIntakeRequestSchema>
