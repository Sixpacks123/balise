import { defineEventHandler } from 'nuxt/server'
import { taskParamsSchema } from '#shared/schemas/tasks'
import { getHandoff } from '../../../../../services/handoffs'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, taskId } = readValidatedParams(event, taskParamsSchema)
  return getHandoff(useDb(), user.id, workspaceId, taskId)
})
