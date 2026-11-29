import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { meetingParamsSchema, updateMeetingSchema } from '#shared/schemas/meetings'
import { updateMeeting } from '../../../../../services/meetings'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, meetingId } = readValidatedParams(event, meetingParamsSchema)
  const input = await readValidatedBody(event, updateMeetingSchema)
  return updateMeeting(useDb(), user.id, workspaceId, meetingId, input)
})
