import { defineEventHandler } from 'nuxt/server'
import { v1PlanningParamsSchema } from '#shared/schemas/v1'
import { getRetro } from '../../../../../../v1/operations'

export default defineEventHandler(async (event) => {
  const auth = requireApiAuth(event)
  const { key, name } = readValidatedParams(event, v1PlanningParamsSchema)
  return getRetro(useDb(), auth, key, name)
})
