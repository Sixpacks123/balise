import { defineEventHandler, setResponseStatus } from 'nuxt/server'
import { taskParamsSchema } from '#shared/schemas/tasks'
import { createTaskIssue } from '../../../../../services/gitlab-issues'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, taskId } = readValidatedParams(event, taskParamsSchema)
  const issue = await createTaskIssue(useDb(), useGitlabClient(), user.id, workspaceId, taskId)
  setResponseStatus(event, 201)
  return issue
})
