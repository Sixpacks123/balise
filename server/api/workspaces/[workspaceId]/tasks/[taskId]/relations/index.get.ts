import { defineEventHandler } from 'nuxt/server'
import { taskParamsSchema } from '#shared/schemas/tasks'
import { listTaskRelations } from '../../../../../../services/task-relations'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, taskId } = readValidatedParams(event, taskParamsSchema)
  return listTaskRelations(useDb(), user.id, workspaceId, taskId)
})
