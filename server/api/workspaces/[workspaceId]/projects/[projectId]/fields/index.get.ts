import { defineEventHandler } from 'nuxt/server'
import { projectParamsSchema } from '#shared/schemas/projects'
import { listFields } from '../../../../../../services/fields'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, projectId } = readValidatedParams(event, projectParamsSchema)
  return listFields(useDb(), user.id, workspaceId, projectId)
})
