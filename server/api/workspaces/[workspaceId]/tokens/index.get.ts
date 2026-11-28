import { defineEventHandler, getValidatedQuery } from 'nuxt/server'
import { tokenListQuerySchema, workspaceParamsSchema } from '#shared/schemas/workspaces'
import { listApiTokens } from '../../../../services/tokens'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId } = readValidatedParams(event, workspaceParamsSchema)
  const { all } = await getValidatedQuery(event, tokenListQuerySchema)
  return listApiTokens(useDb(), user.id, workspaceId, { all })
})
