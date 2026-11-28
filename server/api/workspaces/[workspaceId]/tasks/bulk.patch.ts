import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { bulkUpdateTasksSchema } from '#shared/schemas/tasks'
import { workspaceParamsSchema } from '#shared/schemas/workspaces'
import { updateTasks } from '../../../../services/tasks'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId } = readValidatedParams(event, workspaceParamsSchema)
  const input = await readValidatedBody(event, bulkUpdateTasksSchema)
  return updateTasks(useDb(), user.id, workspaceId, input)
})
