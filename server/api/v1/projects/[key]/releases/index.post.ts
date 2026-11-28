import { defineEventHandler, readValidatedBody, setResponseStatus } from 'nuxt/server'
import { v1CreateReleaseSchema, v1ProjectParamsSchema } from '#shared/schemas/v1'
import { createRelease } from '../../../../../v1/operations'

export default defineEventHandler(async (event) => {
  const auth = requireApiAuth(event)
  const { key } = readValidatedParams(event, v1ProjectParamsSchema)
  const input = await readValidatedBody(event, v1CreateReleaseSchema)
  const created = await createRelease(useDb(), auth, key, input)
  setResponseStatus(event, 201)
  return created
})
