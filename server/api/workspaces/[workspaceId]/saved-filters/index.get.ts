import { createError, defineEventHandler, getValidatedQuery } from 'nuxt/server'
import { planningQuerySchema } from '#shared/schemas/planning'
import { workspaceParamsSchema } from '#shared/schemas/workspaces'
import { listSavedFilters } from '../../../../services/planning'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId } = readValidatedParams(event, workspaceParamsSchema)
  const { projectId } = await getValidatedQuery(event, planningQuerySchema)
  if (!projectId) {
    throw createError({ status: 400, message: 'projectId is required' })
  }
  return listSavedFilters(useDb(), user.id, workspaceId, projectId)
})
