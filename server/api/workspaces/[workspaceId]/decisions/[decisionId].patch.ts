import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { decisionParamsSchema, updateDecisionSchema } from '#shared/schemas/registers'
import { updateDecision } from '../../../../services/registers'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, decisionId } = readValidatedParams(event, decisionParamsSchema)
  const input = await readValidatedBody(event, updateDecisionSchema)
  return updateDecision(useDb(), user.id, workspaceId, decisionId, input)
})
