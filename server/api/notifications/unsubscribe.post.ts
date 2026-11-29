import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { unsubscribeQuerySchema } from '#shared/schemas/notifications'
import { unsubscribe } from '../../services/notification-mail'

export default defineEventHandler(async (event) => {
  const { user, token } = await readValidatedBody(event, unsubscribeQuerySchema)
  await unsubscribe(useDb(), await unsubscribeKey(), user, token)
  return { ok: true }
})
