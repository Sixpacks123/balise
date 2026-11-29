import { defineEventHandler } from 'nuxt/server'
import { listPushEndpoints } from '../../../services/push'

export default defineEventHandler(async (event) => {
  const { user, sessionId } = await requireSessionId(event)
  return {
    publicKey: useRuntimeConfig().vapid.publicKey || null,
    endpoints: await listPushEndpoints(useDb(), user.id, sessionId)
  }
})
