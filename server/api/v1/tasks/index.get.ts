import { defineEventHandler, getValidatedQuery } from 'nuxt/server'
import { v1TaskQuerySchema } from '#shared/schemas/v1'
import { listTasks } from '../../../v1/operations'

export default defineEventHandler(async (event) => {
  const auth = requireApiAuth(event)
  const query = await getValidatedQuery(event, v1TaskQuerySchema)
  return listTasks(useDb(), auth, query)
})
