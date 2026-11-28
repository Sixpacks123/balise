import { defineEventHandler, getValidatedQuery } from 'nuxt/server'
import { gitlabItemsQuerySchema } from '#shared/schemas/gitlab'
import { projectParamsSchema } from '#shared/schemas/projects'
import { listGitlabItems } from '../../../../../services/gitlab'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, projectId } = readValidatedParams(event, projectParamsSchema)
  const query = await getValidatedQuery(event, gitlabItemsQuerySchema)
  return listGitlabItems(useDb(), user.id, workspaceId, { ...query, projectId })
})
