import { defineEventHandler, setResponseStatus } from 'nuxt/server'
import { taskParamsSchema } from '#shared/schemas/tasks'
import { deleteTask } from '../../../../../services/tasks'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, taskId } = readValidatedParams(event, taskParamsSchema)
  await deleteTask(useDb(), user.id, workspaceId, taskId)
  setResponseStatus(event, 204)
})
