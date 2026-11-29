import { defineEventHandler, readValidatedBody, setResponseStatus } from 'nuxt/server'
import { v1LogTimeSchema, v1TaskRefParamsSchema } from '#shared/schemas/v1'
import { logTime } from '../../../../v1/operations'

export default defineEventHandler(async (event) => {
  const auth = requireApiAuth(event)
  const { ref } = readValidatedParams(event, v1TaskRefParamsSchema)
  const input = await readValidatedBody(event, v1LogTimeSchema)
  const entry = await logTime(useDb(), auth, ref, input)
  setResponseStatus(event, 201)
  return entry
})
