import { defineEventHandler, setResponseStatus } from 'nuxt/server'
import { planningParamsSchema } from '#shared/schemas/planning'
import { deleteRelease } from '../../../../services/planning'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, id } = readValidatedParams(event, planningParamsSchema)
  await deleteRelease(useDb(), user.id, workspaceId, id)
  setResponseStatus(event, 204)
})
