import { defineEventHandler, getValidatedQuery } from 'nuxt/server'
import { planningParamsSchema, releaseNotesQuerySchema } from '#shared/schemas/planning'
import { generateReleaseNotes } from '../../../../../services/release-notes'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, id } = readValidatedParams(event, planningParamsSchema)
  const options = await getValidatedQuery(event, releaseNotesQuerySchema)
  return generateReleaseNotes(useDb(), user.id, workspaceId, id, options)
})
