import { defineEventHandler, setResponseStatus } from 'nuxt/server'
import { commentParamsSchema } from '#shared/schemas/tasks'
import { deleteComment } from '../../../../../../services/comments'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, taskId, commentId } = readValidatedParams(event, commentParamsSchema)
  await deleteComment(useDb(), user.id, workspaceId, taskId, commentId)
  setResponseStatus(event, 204)
})
