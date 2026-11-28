import { defineEventHandler } from 'nuxt/server'
import { invitationParamsSchema } from '#shared/schemas/workspaces'
import { cancelInvitation } from '../../../../services/invitations'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, invitationId } = readValidatedParams(event, invitationParamsSchema)
  await cancelInvitation(useDb(), user.id, workspaceId, invitationId)
  return { ok: true }
})
