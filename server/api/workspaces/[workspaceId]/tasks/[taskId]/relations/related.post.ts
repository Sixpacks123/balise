import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { taskRelationSchema } from '#shared/schemas/task-relations'
import { taskParamsSchema } from '#shared/schemas/tasks'
import { relateTasks } from '../../../../../../services/task-relations'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, taskId } = readValidatedParams(event, taskParamsSchema)
  const { taskId: otherId } = await readValidatedBody(event, taskRelationSchema)
  return relateTasks(useDb(), user.id, workspaceId, taskId, otherId)
})
