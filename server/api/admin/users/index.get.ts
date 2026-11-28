import { defineEventHandler, getValidatedQuery } from 'nuxt/server'
import { userQuerySchema } from '#shared/schemas/admin'
import { listUsers } from '../../../services/admin'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const query = await getValidatedQuery(event, userQuerySchema)
  return listUsers(useDb(), user.id, query)
})
