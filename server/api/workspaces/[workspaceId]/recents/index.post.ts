import { defineEventHandler, readValidatedBody, setResponseStatus } from 'nuxt/server'
import { recordRecentSchema } from '#shared/schemas/favorites'
import { workspaceParamsSchema } from '#shared/schemas/workspaces'
import { recordRecent } from '../../../../services/favorites'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId } = readValidatedParams(event, workspaceParamsSchema)
  const input = await readValidatedBody(event, recordRecentSchema)
  await recordRecent(useDb(), user.id, workspaceId, input)
  setResponseStatus(event, 204)
})
