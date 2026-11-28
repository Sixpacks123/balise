import { defineEventHandler } from 'nuxt/server'
import { invitationTokenParamsSchema } from '#shared/schemas/auth'
import { describeInvitation } from '../../../services/invitations'

export default defineEventHandler(async (event) => {
  const { token } = readValidatedParams(event, invitationTokenParamsSchema)
  return describeInvitation(useDb(), token)
})
