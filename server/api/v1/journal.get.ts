import { defineEventHandler, getValidatedQuery } from 'nuxt/server'
import { v1JournalQuerySchema } from '#shared/schemas/v1'
import { getJournal } from '../../v1/operations'

export default defineEventHandler(async (event) => {
  const auth = requireApiAuth(event)
  const query = await getValidatedQuery(event, v1JournalQuerySchema)
  return getJournal(useDb(), auth, query)
})
