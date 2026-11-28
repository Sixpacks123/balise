import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { createReminderSchema, taskParamsSchema } from '#shared/schemas/tasks'
import { createReminder } from '../../../../../../services/notifications'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, taskId } = readValidatedParams(event, taskParamsSchema)
  const { remindAt } = await readValidatedBody(event, createReminderSchema)
  return createReminder(useDb(), user.id, workspaceId, taskId, remindAt)
})
