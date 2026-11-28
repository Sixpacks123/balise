import { defineEventHandler } from 'nuxt/server'
import { userParamsSchema } from '#shared/schemas/admin'
import { revokeUserSessions } from '../../../../services/admin'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { userId } = readValidatedParams(event, userParamsSchema)
  return revokeUserSessions(useDb(), user.id, userId)
})
