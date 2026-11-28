import { defineEventHandler } from 'nuxt/server'
import { projectParamsSchema } from '#shared/schemas/projects'
import { listStatuses } from '../../../../../../services/statuses'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, projectId } = readValidatedParams(event, projectParamsSchema)
  return listStatuses(useDb(), user.id, workspaceId, projectId)
})
