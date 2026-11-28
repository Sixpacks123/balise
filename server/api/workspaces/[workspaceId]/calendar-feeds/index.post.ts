import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { createCalendarFeedSchema } from '#shared/schemas/calendar'
import { workspaceParamsSchema } from '#shared/schemas/workspaces'
import { createCalendarFeed } from '../../../../services/calendar'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId } = readValidatedParams(event, workspaceParamsSchema)
  const input = await readValidatedBody(event, createCalendarFeedSchema)
  const { feed, token } = await createCalendarFeed(useDb(), user.id, workspaceId, input)
  return { ...feed, url: appUrl(event, `/api/calendar/${token}.ics`) }
})
