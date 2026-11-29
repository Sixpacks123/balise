import { defineEventHandler, readValidatedBody, setResponseStatus } from 'nuxt/server'
import { markNotificationsReadSchema } from '#shared/schemas/notifications'
import { workspaceParamsSchema } from '#shared/schemas/workspaces'
import { markNotificationsRead } from '../../../../services/notifications'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId } = readValidatedParams(event, workspaceParamsSchema)
  const { ids } = await readValidatedBody(event, markNotificationsReadSchema)
  await markNotificationsRead(useDb(), user.id, workspaceId, ids)
  setResponseStatus(event, 204)
})
