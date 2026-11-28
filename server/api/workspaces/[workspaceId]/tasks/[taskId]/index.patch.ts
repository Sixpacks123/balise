import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { taskParamsSchema, updateTaskSchema } from '#shared/schemas/tasks'
import { updateTask } from '../../../../../services/tasks'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, taskId } = readValidatedParams(event, taskParamsSchema)
  const input = await readValidatedBody(event, updateTaskSchema)
  return updateTask(useDb(), user.id, workspaceId, taskId, input)
})
