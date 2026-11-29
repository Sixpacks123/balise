import { defineEventHandler } from 'nuxt/server'
import { v1DocumentParamsSchema } from '#shared/schemas/v1'
import { documentFile } from '../../../../../v1/operations'

export default defineEventHandler(async (event) => {
  const auth = requireApiAuth(event)
  const { key, id } = readValidatedParams(event, v1DocumentParamsSchema)
  return fileResponse(await documentFile(useDb(), auth, key, id))
})
