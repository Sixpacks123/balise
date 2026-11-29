import { defineEventHandler, getValidatedQuery } from 'nuxt/server'
import { v1TaskContextQuerySchema, v1TaskRefParamsSchema } from '#shared/schemas/v1'
import { getTaskContext } from '../../../../v1/operations'

export default defineEventHandler(async (event) => {
  const auth = requireApiAuth(event)
  const { ref } = readValidatedParams(event, v1TaskRefParamsSchema)
  const query = await getValidatedQuery(event, v1TaskContextQuerySchema)
  return getTaskContext(useDb(), auth, ref, query)
})
