import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { taskRelationSchema } from '#shared/schemas/task-relations'
import { taskParamsSchema } from '#shared/schemas/tasks'
import { markDuplicate } from '../../../../../../services/task-relations'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, taskId } = readValidatedParams(event, taskParamsSchema)
  const { taskId: originalId } = await readValidatedBody(event, taskRelationSchema)
  return markDuplicate(useDb(), user.id, workspaceId, taskId, originalId)
})
