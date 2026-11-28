import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { createTaskSchema } from '#shared/schemas/tasks'
import { workspaceParamsSchema } from '#shared/schemas/workspaces'
import { createTask } from '../../../../services/tasks'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId } = readValidatedParams(event, workspaceParamsSchema)
  const input = await readValidatedBody(event, createTaskSchema)
  return createTask(useDb(), user.id, workspaceId, input)
})
