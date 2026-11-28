import { defineEventHandler, readValidatedBody, setResponseStatus } from 'nuxt/server'
import { bulkDeleteTasksSchema } from '#shared/schemas/tasks'
import { workspaceParamsSchema } from '#shared/schemas/workspaces'
import { deleteTasks } from '../../../../services/tasks'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId } = readValidatedParams(event, workspaceParamsSchema)
  const { taskIds } = await readValidatedBody(event, bulkDeleteTasksSchema)
  await deleteTasks(useDb(), user.id, workspaceId, taskIds)
  setResponseStatus(event, 204)
})
