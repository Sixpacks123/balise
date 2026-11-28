import { defineEventHandler } from 'nuxt/server'
import { userParamsSchema } from '#shared/schemas/admin'
import { resetTwoFactorByAdmin } from '../../../../services/two-factor'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { userId } = readValidatedParams(event, userParamsSchema)
  await resetTwoFactorByAdmin(useDb(), user.id, userId)
  await audit(event, { actorId: user.id, action: 'user.two_factor_reset', targetType: 'user', targetId: userId })
  return { ok: true }
})
