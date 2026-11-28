import { defineEventHandler, getValidatedQuery } from 'nuxt/server'
import { planningQuerySchema } from '#shared/schemas/planning'
import { workspaceParamsSchema } from '#shared/schemas/workspaces'
import { listReleases } from '../../../../services/planning'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId } = readValidatedParams(event, workspaceParamsSchema)
  const { projectId } = await getValidatedQuery(event, planningQuerySchema)
  return listReleases(useDb(), user.id, workspaceId, projectId)
})
