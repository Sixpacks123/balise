import { defineEventHandler, setResponseStatus } from 'nuxt/server'
import { workspaceParamsSchema } from '#shared/schemas/workspaces'
import { clearFocus } from '../../../../services/focus'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId } = readValidatedParams(event, workspaceParamsSchema)
  await clearFocus(useDb(), user.id, workspaceId)
  setResponseStatus(event, 204)
})
