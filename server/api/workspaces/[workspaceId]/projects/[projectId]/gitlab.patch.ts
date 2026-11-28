import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { gitlabSyncModeSchema } from '#shared/schemas/gitlab'
import { projectParamsSchema } from '#shared/schemas/projects'
import { setSyncMode } from '../../../../../services/gitlab-issues'
import { setFollowMergeRequests } from '../../../../../services/gitlab-merge-requests'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, projectId } = readValidatedParams(event, projectParamsSchema)
  const { mode, followMergeRequests } = await readValidatedBody(event, gitlabSyncModeSchema)
  let link = null
  if (mode) {
    link = await setSyncMode(useDb(), useGitlabClient(), user.id, workspaceId, projectId, mode)
  }
  if (followMergeRequests !== undefined) {
    link = await setFollowMergeRequests(useDb(), user.id, workspaceId, projectId, followMergeRequests)
  }
  return { link }
})
