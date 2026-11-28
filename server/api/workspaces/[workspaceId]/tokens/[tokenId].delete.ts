import { defineEventHandler, setResponseStatus } from 'nuxt/server'
import { tokenParamsSchema } from '#shared/schemas/workspaces'
import { revokeApiToken } from '../../../../services/tokens'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, tokenId } = readValidatedParams(event, tokenParamsSchema)
  await revokeApiToken(useDb(), user.id, workspaceId, tokenId)
  setResponseStatus(event, 204)
})
