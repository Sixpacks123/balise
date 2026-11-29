import { defineEventHandler, getValidatedQuery } from 'nuxt/server'
import { teamJournalQuerySchema } from '#shared/schemas/journal'
import { projectParamsSchema } from '#shared/schemas/projects'
import { getTeamJournal } from '../../../../../services/journal'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, projectId } = readValidatedParams(event, projectParamsSchema)
  const query = await getValidatedQuery(event, teamJournalQuerySchema)
  return getTeamJournal(useDb(), user.id, workspaceId, projectId, query)
})
