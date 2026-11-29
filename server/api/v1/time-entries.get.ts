import { defineEventHandler, getValidatedQuery } from 'nuxt/server'
import { v1TimeEntryQuerySchema } from '#shared/schemas/v1'
import { listTimeEntries } from '../../v1/operations'

export default defineEventHandler(async (event) => {
  const auth = requireApiAuth(event)
  const query = await getValidatedQuery(event, v1TimeEntryQuerySchema)
  return listTimeEntries(useDb(), auth, query)
})
