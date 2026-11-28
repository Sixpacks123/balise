import { defineEventHandler, setResponseStatus } from 'nuxt/server'
import { workspaceParamsSchema } from '#shared/schemas/workspaces'
import { markNotificationsRead } from '../../../../services/notifications'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId } = readValidatedParams(event, workspaceParamsSchema)
  await markNotificationsRead(useDb(), user.id, workspaceId)
  setResponseStatus(event, 204)
})
