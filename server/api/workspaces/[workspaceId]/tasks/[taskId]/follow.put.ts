import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { followTaskSchema } from '#shared/schemas/notifications'
import { taskParamsSchema } from '#shared/schemas/tasks'
import { setTaskFollow } from '../../../../../services/notifications'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, taskId } = readValidatedParams(event, taskParamsSchema)
  const { following } = await readValidatedBody(event, followTaskSchema)
  return setTaskFollow(useDb(), user.id, workspaceId, taskId, following)
})
