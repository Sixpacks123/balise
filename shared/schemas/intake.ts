import * as z from 'zod'
import { taskPriorities, taskStatuses } from './tasks'

export const intakeStatuses = ['pending', 'accepted', 'declined'] as const
export const intakeKinds = ['bug', 'request', 'question'] as const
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

/** Sent by someone without an account. `website` is a trap field: people leave it empty, bots fill it. */
export const publicIntakeSchema = z.object({
  kind: z.enum(intakeKinds),
  title: z.string().trim().min(1).max(200),
  description: z.string().max(5000).default(''),
  email: z.email().max(200).or(z.literal('')).default(''),
  website: z.string().max(200).default('')
})

export const intakeFormTokenParamsSchema = z.object({
  token: z.string().regex(/^form_[\w-]{43}$/)
})

export const createIntakeFormSchema = z.object({
  projectId: z.uuid().nullable().default(null)
})

export const intakeFormQuerySchema = z.object({
  projectId: z.uuid().optional()
})

export const updateIntakeFormSchema = z.object({
  title: z.string().trim().min(1).max(100).optional(),
  intro: z.string().max(2000).optional(),
  enabled: z.boolean().optional()
})

export const intakeFormParamsSchema = z.object({
  workspaceId: z.uuid(),
  formId: z.uuid()
})

export type IntakeKind = typeof intakeKinds[number]
export type PublicIntakeInput = z.output<typeof publicIntakeSchema>
export type CreateIntakeFormInput = z.output<typeof createIntakeFormSchema>
export type UpdateIntakeFormInput = z.output<typeof updateIntakeFormSchema>
export type CreateIntakeRequestInput = z.output<typeof createIntakeRequestSchema>
export type AcceptIntakeRequestInput = z.output<typeof acceptIntakeRequestSchema>
