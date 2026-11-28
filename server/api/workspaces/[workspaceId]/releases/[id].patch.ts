import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { planningParamsSchema, updateReleaseSchema } from '#shared/schemas/planning'
import { updateRelease } from '../../../../services/planning'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, id } = readValidatedParams(event, planningParamsSchema)
  const input = await readValidatedBody(event, updateReleaseSchema)
  return updateRelease(useDb(), user.id, workspaceId, id, input)
})
