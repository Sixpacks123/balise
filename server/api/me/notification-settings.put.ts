import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { notificationSettingsSchema } from '#shared/schemas/notifications'
import { saveNotificationSettings } from '../../services/notification-mail'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const input = await readValidatedBody(event, notificationSettingsSchema)
  return saveNotificationSettings(useDb(), user.id, input)
})
