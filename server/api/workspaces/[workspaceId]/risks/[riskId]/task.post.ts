import { defineEventHandler } from 'nuxt/server'
import { riskParamsSchema } from '#shared/schemas/registers'
import { createRiskTask } from '../../../../../services/registers'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, riskId } = readValidatedParams(event, riskParamsSchema)
  return createRiskTask(useDb(), user.id, workspaceId, riskId)
})
