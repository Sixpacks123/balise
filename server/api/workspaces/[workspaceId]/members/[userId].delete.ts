import { defineEventHandler, setResponseStatus } from 'nuxt/server'
import { memberParamsSchema } from '#shared/schemas/workspaces'
import { removeMember } from '../../../../services/members'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, userId } = readValidatedParams(event, memberParamsSchema)
  await removeMember(useDb(), user.id, workspaceId, userId)
  setResponseStatus(event, 204)
})
