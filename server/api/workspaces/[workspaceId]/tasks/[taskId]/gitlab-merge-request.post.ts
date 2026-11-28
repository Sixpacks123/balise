import { defineEventHandler, setResponseStatus } from 'nuxt/server'
import { taskParamsSchema } from '#shared/schemas/tasks'
import { createTaskMergeRequest } from '../../../../../services/gitlab-merge-requests'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, taskId } = readValidatedParams(event, taskParamsSchema)
  const mergeRequest = await createTaskMergeRequest(useDb(), useGitlabClient(), user.id, workspaceId, taskId)
  setResponseStatus(event, 201)
  return mergeRequest
})
