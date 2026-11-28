import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { statusParamsSchema, updateStatusSchema } from '#shared/schemas/tasks'
import { updateStatus } from '../../../../../../services/statuses'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, projectId, statusId } = readValidatedParams(event, statusParamsSchema)
  const input = await readValidatedBody(event, updateStatusSchema)
  return updateStatus(useDb(), user.id, workspaceId, projectId, statusId, input)
})
