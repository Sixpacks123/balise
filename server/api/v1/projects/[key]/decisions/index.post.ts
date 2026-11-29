import { defineEventHandler, readValidatedBody, setResponseStatus } from 'nuxt/server'
import { v1CreateDecisionSchema, v1ProjectParamsSchema } from '#shared/schemas/v1'
import { createDecision } from '../../../../../v1/operations'

export default defineEventHandler(async (event) => {
  const auth = requireApiAuth(event)
  const { key } = readValidatedParams(event, v1ProjectParamsSchema)
  const input = await readValidatedBody(event, v1CreateDecisionSchema)
  const decision = await createDecision(useDb(), auth, key, input)
  setResponseStatus(event, 201)
  return decision
})
