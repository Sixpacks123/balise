import { defineEventHandler, readValidatedBody, setResponseStatus } from 'nuxt/server'
import { v1ProjectParamsSchema, v1RememberSchema } from '#shared/schemas/v1'
import { remember } from '../../../../../v1/operations'

export default defineEventHandler(async (event) => {
  const auth = requireApiAuth(event)
  const { key } = readValidatedParams(event, v1ProjectParamsSchema)
  const input = await readValidatedBody(event, v1RememberSchema)
  const note = await remember(useDb(), auth, key, input)
  setResponseStatus(event, 201)
  return note
})
