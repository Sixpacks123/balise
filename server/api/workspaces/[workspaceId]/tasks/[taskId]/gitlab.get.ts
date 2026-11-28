import { defineEventHandler } from 'nuxt/server'
import { taskParamsSchema } from '#shared/schemas/tasks'
import { listGitlabItems } from '../../../../../services/gitlab'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, taskId } = readValidatedParams(event, taskParamsSchema)
  return listGitlabItems(useDb(), user.id, workspaceId, { taskId, limit: 50 })
})
