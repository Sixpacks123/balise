import { defineEventHandler } from 'nuxt/server'
import { riskParamsSchema } from '#shared/schemas/registers'
import { deleteRisk } from '../../../../../services/registers'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, riskId } = readValidatedParams(event, riskParamsSchema)
  await deleteRisk(useDb(), user.id, workspaceId, riskId)
  return { ok: true }
})
