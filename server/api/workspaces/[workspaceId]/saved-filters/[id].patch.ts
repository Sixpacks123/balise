import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { planningParamsSchema, updateSavedFilterSchema } from '#shared/schemas/planning'
import { updateSavedFilter } from '../../../../services/planning'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, id } = readValidatedParams(event, planningParamsSchema)
  const input = await readValidatedBody(event, updateSavedFilterSchema)
  return updateSavedFilter(useDb(), user.id, workspaceId, id, input)
})
