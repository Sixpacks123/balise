import { defineEventHandler } from 'nuxt/server'
import { taskParamsSchema } from '#shared/schemas/tasks'
import { getTaskIssue } from '../../../../../services/gitlab-issues'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, taskId } = readValidatedParams(event, taskParamsSchema)
  return getTaskIssue(useDb(), user.id, workspaceId, taskId)
})
