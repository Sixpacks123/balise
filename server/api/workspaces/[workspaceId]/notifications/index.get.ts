import { defineEventHandler, getValidatedQuery } from 'nuxt/server'
import { notificationQuerySchema } from '#shared/schemas/notifications'
import { workspaceParamsSchema } from '#shared/schemas/workspaces'
import { listNotifications } from '../../../../services/notifications'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId } = readValidatedParams(event, workspaceParamsSchema)
  const { filter } = await getValidatedQuery(event, notificationQuerySchema)
  return listNotifications(useDb(), user.id, workspaceId, filter)
})
