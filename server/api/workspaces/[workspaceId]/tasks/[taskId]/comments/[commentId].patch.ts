import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { commentBodySchema, commentParamsSchema } from '#shared/schemas/tasks'
import { updateComment } from '../../../../../../services/comments'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, taskId, commentId } = readValidatedParams(event, commentParamsSchema)
  const { body } = await readValidatedBody(event, commentBodySchema)
  return updateComment(useDb(), user.id, workspaceId, taskId, commentId, body)
})
