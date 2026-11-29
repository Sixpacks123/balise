import { defineEventHandler } from 'nuxt/server'
import { getPushSubscription } from '../../../services/push'

export default defineEventHandler(async (event) => {
  const { user, sessionId } = await requireSessionId(event)
  return {
    publicKey: useVapid()?.publicKey ?? null,
    subscription: await getPushSubscription(useDb(), user.id, sessionId)
  }
})
