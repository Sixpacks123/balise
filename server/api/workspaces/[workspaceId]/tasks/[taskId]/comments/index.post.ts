import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { commentBodySchema, taskParamsSchema } from '#shared/schemas/tasks'
import { addComment } from '../../../../../../services/comments'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, taskId } = readValidatedParams(event, taskParamsSchema)
  const { body } = await readValidatedBody(event, commentBodySchema)
  return addComment(useDb(), user.id, workspaceId, taskId, body)
})
