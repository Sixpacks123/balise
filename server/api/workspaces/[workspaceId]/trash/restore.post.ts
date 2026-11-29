import { defineEventHandler, readValidatedBody, setResponseStatus } from 'nuxt/server'
import { restoreTasksSchema } from '#shared/schemas/tasks'
import { workspaceParamsSchema } from '#shared/schemas/workspaces'
import { restoreTasks } from '../../../../services/trash'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId } = readValidatedParams(event, workspaceParamsSchema)
  const { taskIds } = await readValidatedBody(event, restoreTasksSchema)
  await restoreTasks(useDb(), user.id, workspaceId, taskIds)
  setResponseStatus(event, 204)
})
