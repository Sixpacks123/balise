import { defineEventHandler } from 'nuxt/server'
import { userParamsSchema } from '#shared/schemas/admin'
import { createResetLinkForUser } from '../../../../services/admin'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { userId } = readValidatedParams(event, userParamsSchema)
  const { token } = await createResetLinkForUser(useDb(), user.id, userId)
  await audit(event, { actorId: user.id, action: 'user.reset_link_created', targetType: 'user', targetId: userId })
  return { url: appUrl(event, `/reset-password?token=${token}`) }
})
