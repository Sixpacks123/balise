import { defineEventHandler } from 'nuxt/server'
import { planningParamsSchema } from '#shared/schemas/planning'
import { getRetro } from '../../../../../../services/retros'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, id } = readValidatedParams(event, planningParamsSchema)
  return getRetro(useDb(), user.id, workspaceId, id)
})
