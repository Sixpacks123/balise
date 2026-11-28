import { defineEventHandler } from 'nuxt/server'
import { userParamsSchema } from '#shared/schemas/admin'
import { revokeUserSessions } from '../../../../services/admin'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { userId } = readValidatedParams(event, userParamsSchema)
  const result = await revokeUserSessions(useDb(), user.id, userId)
  await audit(event, { actorId: user.id, action: 'user.sessions_revoked', targetType: 'user', targetId: userId, data: result })
  return result
})
