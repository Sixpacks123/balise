import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { gitlabIssueSchema } from '#shared/schemas/gitlab'
import { taskParamsSchema } from '#shared/schemas/tasks'
import { linkTaskIssue } from '../../../../../services/gitlab-issues'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, taskId } = readValidatedParams(event, taskParamsSchema)
  const { iid } = await readValidatedBody(event, gitlabIssueSchema)
  return linkTaskIssue(useDb(), useGitlabClient(), user.id, workspaceId, taskId, iid)
})
