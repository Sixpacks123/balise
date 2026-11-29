import * as z from 'zod'

export const riskLevels = ['low', 'medium', 'high'] as const
export const riskStatuses = ['open', 'mitigated', 'occurred', 'closed'] as const
export const decisionStatuses = ['proposed', 'accepted', 'superseded'] as const

export type RiskLevel = typeof riskLevels[number]
export type RiskStatus = typeof riskStatuses[number]
export type DecisionStatus = typeof decisionStatuses[number]

/** Criticality of a risk: probability times impact, each scored 1 to 3. High from 6, medium from 3. */
export function riskCriticality(risk: { probability: RiskLevel, impact: RiskLevel }): RiskLevel {
  const score = (riskLevels.indexOf(risk.probability) + 1) * (riskLevels.indexOf(risk.impact) + 1)
  return score >= 6 ? 'high' : score >= 3 ? 'medium' : 'low'
}

const title = z.string().trim().min(1).max(200)
const text = z.string().max(20000)
const optionalDate = z.iso.date().nullable()

export const createRiskSchema = z.object({
  projectId: z.uuid(),
  title,
  description: text.default(''),
  probability: z.enum(riskLevels).default('medium'),
  impact: z.enum(riskLevels).default('medium'),
  ownerId: z.uuid().nullable().default(null),
  mitigation: text.default(''),
  status: z.enum(riskStatuses).default('open'),
  reviewDate: optionalDate.default(null),
  milestoneId: z.uuid().nullable().default(null),
  releaseId: z.uuid().nullable().default(null)
})

export const updateRiskSchema = createRiskSchema.omit({ projectId: true }).partial()

export const createDecisionSchema = z.object({
  projectId: z.uuid(),
  title,
  context: text.default(''),
  decision: text.default(''),
  decidedOn: optionalDate.default(null),
  deciderId: z.uuid().nullable().default(null),
  status: z.enum(decisionStatuses).default('proposed'),
  supersededById: z.uuid().nullable().default(null),
  taskIds: z.array(z.uuid()).max(50).default([])
})

export const updateDecisionSchema = createDecisionSchema.omit({ projectId: true }).partial()

export const registerQuerySchema = z.object({
  projectId: z.uuid()
})

export const riskParamsSchema = z.object({
  workspaceId: z.uuid(),
  riskId: z.uuid()
})

export const decisionParamsSchema = z.object({
  workspaceId: z.uuid(),
  decisionId: z.uuid()
})

export type CreateRiskInput = z.output<typeof createRiskSchema>
export type UpdateRiskInput = z.output<typeof updateRiskSchema>
export type CreateDecisionInput = z.output<typeof createDecisionSchema>
export type UpdateDecisionInput = z.output<typeof updateDecisionSchema>
