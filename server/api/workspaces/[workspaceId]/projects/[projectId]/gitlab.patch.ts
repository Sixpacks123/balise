import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { gitlabSyncModeSchema } from '#shared/schemas/gitlab'
import { projectParamsSchema } from '#shared/schemas/projects'
import { setSyncMode } from '../../../../../services/gitlab-issues'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, projectId } = readValidatedParams(event, projectParamsSchema)
  const { mode } = await readValidatedBody(event, gitlabSyncModeSchema)
  return { link: await setSyncMode(useDb(), useGitlabClient(), user.id, workspaceId, projectId, mode) }
})
