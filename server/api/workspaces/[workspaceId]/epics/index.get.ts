import { defineEventHandler, getValidatedQuery } from 'nuxt/server'
import { epicQuerySchema } from '#shared/schemas/epics'
import { workspaceParamsSchema } from '#shared/schemas/workspaces'
import { listEpics } from '../../../../services/epics'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId } = readValidatedParams(event, workspaceParamsSchema)
  const { projectId } = await getValidatedQuery(event, epicQuerySchema)
  return listEpics(useDb(), user.id, workspaceId, projectId)
})
