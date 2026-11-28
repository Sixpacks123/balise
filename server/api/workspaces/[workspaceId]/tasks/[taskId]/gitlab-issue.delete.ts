import { defineEventHandler, setResponseStatus } from 'nuxt/server'
import { taskParamsSchema } from '#shared/schemas/tasks'
import { unlinkTaskIssue } from '../../../../../services/gitlab-issues'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, taskId } = readValidatedParams(event, taskParamsSchema)
  await unlinkTaskIssue(useDb(), user.id, workspaceId, taskId)
  setResponseStatus(event, 204)
})
