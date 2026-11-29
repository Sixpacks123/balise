import { defineEventHandler, readValidatedBody, setResponseStatus } from 'nuxt/server'
import { v1CreateRiskSchema, v1ProjectParamsSchema } from '#shared/schemas/v1'
import { createRisk } from '../../../../../v1/operations'

export default defineEventHandler(async (event) => {
  const auth = requireApiAuth(event)
  const { key } = readValidatedParams(event, v1ProjectParamsSchema)
  const input = await readValidatedBody(event, v1CreateRiskSchema)
  const risk = await createRisk(useDb(), auth, key, input)
  setResponseStatus(event, 201)
  return risk
})
