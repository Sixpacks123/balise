import { defineEventHandler } from 'nuxt/server'
import { projectParamsSchema } from '#shared/schemas/projects'
import { listProjectMembers } from '../../../../../../services/projects'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, projectId } = readValidatedParams(event, projectParamsSchema)
  return listProjectMembers(useDb(), user.id, workspaceId, projectId)
})
