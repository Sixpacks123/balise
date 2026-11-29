import { defineEventHandler, getValidatedQuery } from 'nuxt/server'
import { v1ProjectParamsSchema, v1TeamJournalQuerySchema } from '#shared/schemas/v1'
import { getTeamJournal } from '../../../../v1/operations'

export default defineEventHandler(async (event) => {
  const auth = requireApiAuth(event)
  const { key } = readValidatedParams(event, v1ProjectParamsSchema)
  const query = await getValidatedQuery(event, v1TeamJournalQuerySchema)
  return getTeamJournal(useDb(), auth, key, query)
})
