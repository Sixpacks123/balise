import { defineEventHandler } from 'nuxt/server'
import { taskRelationParamsSchema } from '#shared/schemas/task-relations'
import { unrelateTasks } from '../../../../../../services/task-relations'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, taskId, otherId } = readValidatedParams(event, taskRelationParamsSchema)
  return unrelateTasks(useDb(), user.id, workspaceId, taskId, otherId)
})
