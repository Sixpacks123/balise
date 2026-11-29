import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { pushUnsubscribeSchema } from '#shared/schemas/push'
import { unsubscribePush } from '../../../services/push'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { endpoint } = await readValidatedBody(event, pushUnsubscribeSchema)
  await unsubscribePush(useDb(), user.id, endpoint)
  return { ok: true }
})
