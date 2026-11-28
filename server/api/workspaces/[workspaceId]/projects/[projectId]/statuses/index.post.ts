import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { projectParamsSchema } from '#shared/schemas/projects'
import { createStatusSchema } from '#shared/schemas/tasks'
import { createStatus } from '../../../../../../services/statuses'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, projectId } = readValidatedParams(event, projectParamsSchema)
  const input = await readValidatedBody(event, createStatusSchema)
  return createStatus(useDb(), user.id, workspaceId, projectId, input)
})
