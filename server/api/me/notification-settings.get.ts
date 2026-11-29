import { defineEventHandler } from 'nuxt/server'
import { getNotificationSettings } from '../../services/notification-mail'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  return getNotificationSettings(useDb(), user.id)
})
