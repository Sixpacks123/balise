import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { taskParamsSchema } from '#shared/schemas/tasks'
import { startTimerSchema } from '#shared/schemas/time'
import { startTimer } from '../../../../../services/time'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, taskId } = readValidatedParams(event, taskParamsSchema)
  const { day } = await readValidatedBody(event, startTimerSchema)
  return startTimer(useDb(), user.id, workspaceId, taskId, day)
})
