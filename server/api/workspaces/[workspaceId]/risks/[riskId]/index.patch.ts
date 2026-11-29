import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { riskParamsSchema, updateRiskSchema } from '#shared/schemas/registers'
import { updateRisk } from '../../../../../services/registers'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, riskId } = readValidatedParams(event, riskParamsSchema)
  const input = await readValidatedBody(event, updateRiskSchema)
  return updateRisk(useDb(), user.id, workspaceId, riskId, input)
})
