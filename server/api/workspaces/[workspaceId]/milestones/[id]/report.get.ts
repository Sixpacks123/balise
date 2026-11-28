import { defineEventHandler } from 'nuxt/server'
import { planningParamsSchema } from '#shared/schemas/planning'
import { getPlanningReport } from '../../../../../services/planning'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, id } = readValidatedParams(event, planningParamsSchema)
  return getPlanningReport(useDb(), user.id, workspaceId, 'milestone', id)
})
