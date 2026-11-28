import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { planningParamsSchema, updateCycleSchema } from '#shared/schemas/planning'
import { updateCycle } from '../../../../services/planning'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, id } = readValidatedParams(event, planningParamsSchema)
  const input = await readValidatedBody(event, updateCycleSchema)
  return updateCycle(useDb(), user.id, workspaceId, id, input)
})
