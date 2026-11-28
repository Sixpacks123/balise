import { defineEventHandler, getValidatedQuery } from 'nuxt/server'
import { activityQuerySchema, workspaceParamsSchema } from '#shared/schemas/workspaces'
import { listActivity } from '../../../services/activity'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId } = readValidatedParams(event, workspaceParamsSchema)
  const query = await getValidatedQuery(event, activityQuerySchema)
  return listActivity(useDb(), user.id, workspaceId, query)
})
