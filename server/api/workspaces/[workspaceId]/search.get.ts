import { defineEventHandler, getValidatedQuery } from 'nuxt/server'
import { searchQuerySchema } from '#shared/schemas/search'
import { workspaceParamsSchema } from '#shared/schemas/workspaces'
import { search } from '../../../services/search'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId } = readValidatedParams(event, workspaceParamsSchema)
  const query = await getValidatedQuery(event, searchQuerySchema)
  return search(useDb(), user.id, workspaceId, query)
})
