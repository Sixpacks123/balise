import { defineEventHandler } from 'nuxt/server'
import { identityParamsSchema } from '#shared/schemas/admin'
import { removeUserIdentity } from '../../../../../services/admin'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { userId, identityId } = readValidatedParams(event, identityParamsSchema)
  const { provider } = await removeUserIdentity(useDb(), user.id, userId, identityId)
  await audit(event, { actorId: user.id, action: 'user.identity_removed', targetType: 'user', targetId: userId, data: { provider } })
  return { ok: true }
})
