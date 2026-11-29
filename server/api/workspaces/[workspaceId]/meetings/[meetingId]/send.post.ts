import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { meetingExportQuerySchema, meetingParamsSchema } from '#shared/schemas/meetings'
import { sendMeetingMinutes } from '../../../../../services/meetings'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, meetingId } = readValidatedParams(event, meetingParamsSchema)
  const { locale, timeZone } = await readValidatedBody(event, meetingExportQuerySchema)
  return sendMeetingMinutes(useDb(), user.id, workspaceId, meetingId, locale, timeZone, sendMail)
})
