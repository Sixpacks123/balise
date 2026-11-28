import { defineEventHandler } from 'nuxt/server'
import { invitationTokenParamsSchema } from '#shared/schemas/auth'
import { acceptInvitation } from '../../../services/invitations'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { token } = readValidatedParams(event, invitationTokenParamsSchema)
  return acceptInvitation(useDb(), user.id, token)
})
