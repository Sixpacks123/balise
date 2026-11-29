import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { v1RegisterParamsSchema, v1UpdateDecisionSchema } from '#shared/schemas/v1'
import { updateDecision } from '../../../../../v1/operations'

export default defineEventHandler(async (event) => {
  const auth = requireApiAuth(event)
  const { key, id } = readValidatedParams(event, v1RegisterParamsSchema)
  const input = await readValidatedBody(event, v1UpdateDecisionSchema)
  return updateDecision(useDb(), auth, key, id, input)
})
