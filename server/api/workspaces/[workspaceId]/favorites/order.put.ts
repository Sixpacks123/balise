import { defineEventHandler, readValidatedBody, setResponseStatus } from 'nuxt/server'
import { reorderFavoritesSchema } from '#shared/schemas/favorites'
import { workspaceParamsSchema } from '#shared/schemas/workspaces'
import { reorderFavorites } from '../../../../services/favorites'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId } = readValidatedParams(event, workspaceParamsSchema)
  const { ids } = await readValidatedBody(event, reorderFavoritesSchema)
  await reorderFavorites(useDb(), user.id, workspaceId, ids)
  setResponseStatus(event, 204)
})
