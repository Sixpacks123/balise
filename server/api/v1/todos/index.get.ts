import { defineEventHandler, getValidatedQuery } from 'nuxt/server'
import { v1TodoQuerySchema } from '#shared/schemas/v1'
import { listTodos } from '../../../v1/operations'

export default defineEventHandler(async (event) => {
  const auth = requireApiAuth(event)
  const { done } = await getValidatedQuery(event, v1TodoQuerySchema)
  return listTodos(useDb(), auth, done)
})
