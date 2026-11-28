import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { v1PlanningParamsSchema, v1UpdateReleaseSchema } from '#shared/schemas/v1'
import { updateRelease } from '../../../../../v1/operations'

export default defineEventHandler(async (event) => {
  const auth = requireApiAuth(event)
  const { key, name } = readValidatedParams(event, v1PlanningParamsSchema)
  const input = await readValidatedBody(event, v1UpdateReleaseSchema)
  return updateRelease(useDb(), auth, key, name, input)
})
