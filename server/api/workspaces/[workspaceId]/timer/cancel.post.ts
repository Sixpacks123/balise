import { defineEventHandler, setResponseStatus } from 'nuxt/server'
import { workspaceParamsSchema } from '#shared/schemas/workspaces'
import { cancelTimer } from '../../../../services/time'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId } = readValidatedParams(event, workspaceParamsSchema)
  await cancelTimer(useDb(), user.id, workspaceId)
  setResponseStatus(event, 204)
})
