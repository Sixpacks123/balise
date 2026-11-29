import { defineEventHandler, setResponseStatus } from 'nuxt/server'
import { taskParamsSchema } from '#shared/schemas/tasks'
import { purgeTask } from '../../../../services/trash'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, taskId } = readValidatedParams(event, taskParamsSchema)
  await purgeTask(useDb(), user.id, workspaceId, taskId)
  setResponseStatus(event, 204)
})
