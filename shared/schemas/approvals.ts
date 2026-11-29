import * as z from 'zod'

export const approvalModes = ['all', 'any'] as const
export const approvalStatuses = ['pending', 'approved', 'rejected', 'canceled', 'outdated'] as const
export const approvalDecisions = ['approved', 'rejected'] as const

export type ApprovalMode = typeof approvalModes[number]
export type ApprovalStatus = typeof approvalStatuses[number]
export type ApprovalDecision = typeof approvalDecisions[number]

export const requestApprovalSchema = z.object({
  reviewerIds: z.array(z.uuid()).min(1).max(20),
  message: z.string().trim().max(2000).default(''),
  mode: z.enum(approvalModes).default('all').describe('all: every approver must approve; any: one approval is enough'),
  restartOnChange: z.boolean().default(false).describe('Ask again when the description changes after approval')
})

export const decideApprovalSchema = z.object({
  decision: z.enum(approvalDecisions),
  comment: z.string().trim().max(2000).default('')
}).refine(value => value.decision === 'approved' || value.comment, { message: 'Say why when rejecting', path: ['comment'] })

export const approvalParamsSchema = z.object({
  workspaceId: z.uuid(),
  approvalId: z.uuid()
})

export type RequestApprovalInput = z.output<typeof requestApprovalSchema>
export type DecideApprovalInput = z.output<typeof decideApprovalSchema>
