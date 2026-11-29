import { defineEventHandler, readValidatedBody, setResponseStatus } from 'nuxt/server'
import { taskParamsSchema } from '#shared/schemas/tasks'
import { logTimeSchema } from '#shared/schemas/time'
import { logTime } from '../../../../../services/time'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, taskId } = readValidatedParams(event, taskParamsSchema)
  const input = await readValidatedBody(event, logTimeSchema)
  const entry = await logTime(useDb(), user.id, workspaceId, taskId, input)
  setResponseStatus(event, 201)
  return entry
})
