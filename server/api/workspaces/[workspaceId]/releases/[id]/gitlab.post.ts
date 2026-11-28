import { defineEventHandler } from 'nuxt/server'
import { planningParamsSchema } from '#shared/schemas/planning'
import { publishGitlabRelease } from '../../../../../services/gitlab-releases'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, id } = readValidatedParams(event, planningParamsSchema)
  return publishGitlabRelease(useDb(), useGitlabClient(), user.id, workspaceId, id)
})
