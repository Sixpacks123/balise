import { defineEventHandler } from 'nuxt/server'
import { taskParamsSchema } from '#shared/schemas/tasks'
import { getTask } from '../../../../../services/tasks'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, taskId } = readValidatedParams(event, taskParamsSchema)
  return getTask(useDb(), user.id, workspaceId, taskId)
})
