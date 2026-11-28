import { defineEventHandler } from 'nuxt/server'
import { calendarTokenParamsSchema } from '#shared/schemas/calendar'
import { renderCalendarFeed } from '../../services/calendar'

/** Read by calendar apps, without a session: the secret token in the URL is the access. */
export default defineEventHandler(async (event) => {
  await limitByIp(event, 'calendar')
  const { token } = readValidatedParams(event, calendarTokenParamsSchema)
  const ics = await renderCalendarFeed(useDb(), token, appUrl(event, '/'))
  event.res.headers.set('content-type', 'text/calendar; charset=utf-8')
  event.res.headers.set('cache-control', 'private, max-age=300')
  return ics
})
