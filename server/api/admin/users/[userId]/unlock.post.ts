import { defineEventHandler } from 'nuxt/server'
import { userParamsSchema } from '#shared/schemas/admin'
import { unlockUser } from '../../../../services/admin'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { userId } = readValidatedParams(event, userParamsSchema)
  await unlockUser(useDb(), user.id, userId)
  await audit(event, { actorId: user.id, action: 'user.unlocked', targetType: 'user', targetId: userId })
  return { ok: true }
})
