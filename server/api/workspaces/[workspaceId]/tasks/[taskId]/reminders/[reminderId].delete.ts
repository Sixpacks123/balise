import { defineEventHandler, setResponseStatus } from 'nuxt/server'
import { reminderParamsSchema } from '#shared/schemas/tasks'
import { deleteReminder } from '../../../../../../services/notifications'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, reminderId } = readValidatedParams(event, reminderParamsSchema)
  await deleteReminder(useDb(), user.id, workspaceId, reminderId)
  setResponseStatus(event, 204)
})
