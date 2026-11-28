import { defineEventHandler } from 'nuxt/server'
import { workspaceParamsSchema } from '#shared/schemas/workspaces'
import { listFavorites } from '../../../../services/favorites'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId } = readValidatedParams(event, workspaceParamsSchema)
  return listFavorites(useDb(), user.id, workspaceId)
})
