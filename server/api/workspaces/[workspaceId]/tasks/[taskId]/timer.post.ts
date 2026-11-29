import { defineEventHandler } from 'nuxt/server'
import { taskParamsSchema } from '#shared/schemas/tasks'
import { startTimer } from '../../../../../services/time'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, taskId } = readValidatedParams(event, taskParamsSchema)
  return startTimer(useDb(), user.id, workspaceId, taskId)
})
