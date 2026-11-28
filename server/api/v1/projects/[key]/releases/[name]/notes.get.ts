import { defineEventHandler, getValidatedQuery } from 'nuxt/server'
import { v1PlanningParamsSchema, v1ReleaseNotesQuerySchema } from '#shared/schemas/v1'
import { getReleaseNotes } from '../../../../../../v1/operations'

export default defineEventHandler(async (event) => {
  const auth = requireApiAuth(event)
  const { key, name } = readValidatedParams(event, v1PlanningParamsSchema)
  const options = await getValidatedQuery(event, v1ReleaseNotesQuerySchema)
  return getReleaseNotes(useDb(), auth, key, name, options)
})
