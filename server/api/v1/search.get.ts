import { defineEventHandler, getValidatedQuery } from 'nuxt/server'
import { v1SearchQuerySchema } from '#shared/schemas/v1'
import { search } from '../../v1/operations'

export default defineEventHandler(async (event) => {
  const auth = requireApiAuth(event)
  const query = await getValidatedQuery(event, v1SearchQuerySchema)
  return search(useDb(), auth, query)
})
