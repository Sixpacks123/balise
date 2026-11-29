import { defineEventHandler, getValidatedQuery } from 'nuxt/server'
import { v1TaskQuerySchema } from '#shared/schemas/v1'
import { listTasks } from '../../../v1/operations'

export default defineEventHandler(async (event) => {
  const auth = requireApiAuth(event)
  const query = await getValidatedQuery(event, v1TaskQuerySchema)
  const { tasks, next } = await listTasks(useDb(), auth, query)
  if (next) {
    event.res.headers.set('x-next-cursor', next)
  }
  return tasks
})
