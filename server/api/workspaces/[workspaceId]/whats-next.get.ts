import { defineEventHandler, getValidatedQuery } from 'nuxt/server'
import { whatsNextQuerySchema } from '#shared/schemas/whats-next'
import { workspaceParamsSchema } from '#shared/schemas/workspaces'
import { getWhatsNext } from '../../../services/whats-next'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId } = readValidatedParams(event, workspaceParamsSchema)
  const query = await getValidatedQuery(event, whatsNextQuerySchema)
  return getWhatsNext(useDb(), user.id, workspaceId, query)
})
