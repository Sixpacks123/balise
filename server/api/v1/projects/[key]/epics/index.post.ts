import { defineEventHandler, readValidatedBody, setResponseStatus } from 'nuxt/server'
import { v1CreateEpicSchema, v1ProjectParamsSchema } from '#shared/schemas/v1'
import { createEpic } from '../../../../../v1/operations'

export default defineEventHandler(async (event) => {
  const auth = requireApiAuth(event)
  const { key } = readValidatedParams(event, v1ProjectParamsSchema)
  const input = await readValidatedBody(event, v1CreateEpicSchema)
  const epic = await createEpic(useDb(), auth, key, input)
  setResponseStatus(event, 201)
  return epic
})
