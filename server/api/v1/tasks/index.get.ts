import { defineEventHandler, getValidatedQuery } from 'nuxt/server'
import { v1TaskQuerySchema } from '#shared/schemas/v1'
import { listTasks } from '../../../v1/operations'

export default defineEventHandler(async (event) => {
  const auth = requireApiAuth(event)
  const query = await getValidatedQuery(event, v1TaskQuerySchema)
  const { tasks, next, deleted, deletedTruncated, at } = await listTasks(useDb(), auth, query)
  if (next) {
    event.res.headers.set('x-next-cursor', next)
  }
  event.res.headers.set('x-read-at', at)
  if (deleted.length) {
    event.res.headers.set('x-deleted-tasks', deleted.join(','))
  }
  if (deletedTruncated) {
    event.res.headers.set('x-deleted-tasks-truncated', 'true')
  }
  return tasks
})
