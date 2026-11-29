import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { v1MeetingParamsSchema, v1UpdateMeetingSchema } from '#shared/schemas/v1'
import { updateMeeting } from '../../../../../../v1/operations'

export default defineEventHandler(async (event) => {
  const auth = requireApiAuth(event)
  const { key, id } = readValidatedParams(event, v1MeetingParamsSchema)
  const input = await readValidatedBody(event, v1UpdateMeetingSchema)
  return updateMeeting(useDb(), auth, key, id, input)
})
