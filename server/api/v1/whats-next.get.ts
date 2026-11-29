import { defineEventHandler, getValidatedQuery } from 'nuxt/server'
import { whatsNextQuerySchema } from '#shared/schemas/whats-next'
import { whatsNext } from '../../v1/operations'

export default defineEventHandler(async (event) => {
  const auth = requireApiAuth(event)
  const query = await getValidatedQuery(event, whatsNextQuerySchema)
  return whatsNext(useDb(), auth, query)
})
