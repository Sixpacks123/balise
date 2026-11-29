import { defineEventHandler, getValidatedQuery } from 'nuxt/server'
import { meetingExportQuerySchema, meetingParamsSchema } from '#shared/schemas/meetings'
import { meetingMarkdown } from '../../../../../services/meetings'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, meetingId } = readValidatedParams(event, meetingParamsSchema)
  const { locale, timeZone } = await getValidatedQuery(event, meetingExportQuerySchema)
  const { meeting, markdown } = await meetingMarkdown(useDb(), user.id, workspaceId, meetingId, locale, timeZone)
  return new Response(markdown, {
    headers: {
      'Content-Type': 'text/markdown; charset=utf-8',
      'Content-Disposition': `attachment; filename="meeting-${meeting.startsAt.toISOString().slice(0, 10)}.md"`
    }
  })
})
