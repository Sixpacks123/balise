import { defineEventHandler, getValidatedQuery } from 'nuxt/server'
import { taskQuerySchema } from '#shared/schemas/tasks'
import { workspaceParamsSchema } from '#shared/schemas/workspaces'
import { listTasks } from '../../../../services/tasks'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId } = readValidatedParams(event, workspaceParamsSchema)
  const query = await getValidatedQuery(event, taskQuerySchema)
  return listTasks(useDb(), user.id, workspaceId, query)
})
