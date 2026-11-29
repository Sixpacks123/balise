import { defineEventHandler, getValidatedQuery } from 'nuxt/server'
import { v1NotificationQuerySchema } from '#shared/schemas/v1'
import { listNotifications } from '../../../v1/operations'

export default defineEventHandler(async (event) => {
  const auth = requireApiAuth(event)
  const { filter } = await getValidatedQuery(event, v1NotificationQuerySchema)
  return listNotifications(useDb(), auth, filter)
})
