import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { handoffSchema, taskParamsSchema } from '#shared/schemas/tasks'
import { saveHandoff } from '../../../../../services/handoffs'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, taskId } = readValidatedParams(event, taskParamsSchema)
  const input = await readValidatedBody(event, handoffSchema)
  return saveHandoff(useDb(), user.id, workspaceId, taskId, input)
})
