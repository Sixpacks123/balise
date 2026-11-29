import { defineEventHandler, getValidatedQuery } from 'nuxt/server'
import { v1ProjectParamsSchema, v1RecallQuerySchema } from '#shared/schemas/v1'
import { recall } from '../../../../../v1/operations'

export default defineEventHandler(async (event) => {
  const auth = requireApiAuth(event)
  const { key } = readValidatedParams(event, v1ProjectParamsSchema)
  const query = await getValidatedQuery(event, v1RecallQuerySchema)
  return recall(useDb(), auth, key, query)
})
