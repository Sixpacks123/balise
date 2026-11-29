import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { v1RegisterParamsSchema, v1UpdateRiskSchema } from '#shared/schemas/v1'
import { updateRisk } from '../../../../../../v1/operations'

export default defineEventHandler(async (event) => {
  const auth = requireApiAuth(event)
  const { key, id } = readValidatedParams(event, v1RegisterParamsSchema)
  const input = await readValidatedBody(event, v1UpdateRiskSchema)
  return updateRisk(useDb(), auth, key, id, input)
})
