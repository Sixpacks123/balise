import { defineEventHandler, readValidatedBody, setResponseStatus } from 'nuxt/server'
import { v1CreateCycleSchema, v1ProjectParamsSchema } from '#shared/schemas/v1'
import { createCycle } from '../../../../../v1/operations'

export default defineEventHandler(async (event) => {
  const auth = requireApiAuth(event)
  const { key } = readValidatedParams(event, v1ProjectParamsSchema)
  const input = await readValidatedBody(event, v1CreateCycleSchema)
  const created = await createCycle(useDb(), auth, key, input)
  setResponseStatus(event, 201)
  return created
})
