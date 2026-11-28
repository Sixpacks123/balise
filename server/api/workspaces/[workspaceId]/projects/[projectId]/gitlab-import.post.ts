import { defineEventHandler, readValidatedBody, setResponseStatus } from 'nuxt/server'
import { gitlabIssueSchema } from '#shared/schemas/gitlab'
import { projectParamsSchema } from '#shared/schemas/projects'
import { importIssue } from '../../../../../services/gitlab-issues'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, projectId } = readValidatedParams(event, projectParamsSchema)
  const { iid } = await readValidatedBody(event, gitlabIssueSchema)
  const task = await importIssue(useDb(), useGitlabClient(), user.id, workspaceId, projectId, iid)
  setResponseStatus(event, 201)
  return task
})
