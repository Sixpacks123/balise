import { defineEventHandler, setResponseStatus } from 'nuxt/server'
import { calendarFeedParamsSchema } from '#shared/schemas/calendar'
import { deleteCalendarFeed } from '../../../../services/calendar'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, feedId } = readValidatedParams(event, calendarFeedParamsSchema)
  await deleteCalendarFeed(useDb(), user.id, workspaceId, feedId)
  setResponseStatus(event, 204)
})
