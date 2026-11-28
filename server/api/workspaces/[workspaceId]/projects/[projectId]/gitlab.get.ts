import { defineEventHandler } from 'nuxt/server'
import { projectParamsSchema } from '#shared/schemas/projects'
import { getLink } from '../../../../../services/gitlab'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, projectId } = readValidatedParams(event, projectParamsSchema)
  return { link: await getLink(useDb(), user.id, workspaceId, projectId) }
})
