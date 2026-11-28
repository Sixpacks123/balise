import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { calendarFeedParamsSchema, updateCalendarFeedSchema } from '#shared/schemas/calendar'
import { updateCalendarFeed } from '../../../../services/calendar'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, feedId } = readValidatedParams(event, calendarFeedParamsSchema)
  const input = await readValidatedBody(event, updateCalendarFeedSchema)
  return updateCalendarFeed(useDb(), user.id, workspaceId, feedId, input)
})
