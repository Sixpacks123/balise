import { defineEventHandler, getValidatedQuery } from 'nuxt/server'
import { v1TaskDetailQuerySchema, v1TaskRefParamsSchema } from '#shared/schemas/v1'
import { getTask } from '../../../../v1/operations'

export default defineEventHandler(async (event) => {
  const auth = requireApiAuth(event)
  const { ref } = readValidatedParams(event, v1TaskRefParamsSchema)
  const query = await getValidatedQuery(event, v1TaskDetailQuerySchema)
  return getTask(useDb(), auth, ref, query)
})
