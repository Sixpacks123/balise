import { defineEventHandler, getValidatedQuery } from 'nuxt/server'
import { journalQuerySchema } from '#shared/schemas/journal'
import { workspaceParamsSchema } from '#shared/schemas/workspaces'
import { getJournal } from '../../../../services/journal'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId } = readValidatedParams(event, workspaceParamsSchema)
  const query = await getValidatedQuery(event, journalQuerySchema)
  return getJournal(useDb(), user.id, workspaceId, query)
})
