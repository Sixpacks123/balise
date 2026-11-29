import { defineEventHandler, getValidatedQuery } from 'nuxt/server'
import { timeEntryQuerySchema } from '#shared/schemas/time'
import { workspaceParamsSchema } from '#shared/schemas/workspaces'
import { listTimeEntries } from '../../../../services/time'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId } = readValidatedParams(event, workspaceParamsSchema)
  const query = await getValidatedQuery(event, timeEntryQuerySchema)
  return listTimeEntries(useDb(), user.id, workspaceId, query)
})
