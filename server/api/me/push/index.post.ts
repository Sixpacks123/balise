import { createError, defineEventHandler, readValidatedBody } from 'nuxt/server'
import { pushSubscriptionSchema } from '#shared/schemas/push'
import { subscribePush } from '../../../services/push'

export default defineEventHandler(async (event) => {
  const { user, sessionId } = await requireSessionId(event)
  if (!useRuntimeConfig().vapid.publicKey) {
    throw createError({ status: 503, message: 'Web Push is not configured' })
  }
  const input = await readValidatedBody(event, pushSubscriptionSchema)
  await subscribePush(useDb(), user.id, sessionId, input)
  return { ok: true }
})
