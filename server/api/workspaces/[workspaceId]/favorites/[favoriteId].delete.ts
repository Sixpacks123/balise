import { defineEventHandler, setResponseStatus } from 'nuxt/server'
import { favoriteParamsSchema } from '#shared/schemas/favorites'
import { removeFavorite } from '../../../../services/favorites'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, favoriteId } = readValidatedParams(event, favoriteParamsSchema)
  await removeFavorite(useDb(), user.id, workspaceId, favoriteId)
  setResponseStatus(event, 204)
})
