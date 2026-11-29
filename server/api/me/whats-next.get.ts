import { defineEventHandler, getValidatedQuery } from 'nuxt/server'
import { whatsNextQuerySchema } from '#shared/schemas/whats-next'
import { getMyWhatsNext } from '../../services/whats-next'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const query = await getValidatedQuery(event, whatsNextQuerySchema)
  return getMyWhatsNext(useDb(), user.id, query)
})
