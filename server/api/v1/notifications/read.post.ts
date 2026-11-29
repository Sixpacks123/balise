import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { markNotificationsReadSchema } from '#shared/schemas/notifications'
import { readNotifications } from '../../../v1/operations'

export default defineEventHandler(async (event) => {
  const auth = requireApiAuth(event)
  const { ids } = await readValidatedBody(event, markNotificationsReadSchema)
  return readNotifications(useDb(), auth, ids)
})
