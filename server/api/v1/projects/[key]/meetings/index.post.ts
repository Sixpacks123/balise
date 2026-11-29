import { defineEventHandler, readValidatedBody, setResponseStatus } from 'nuxt/server'
import { v1CreateMeetingSchema, v1ProjectParamsSchema } from '#shared/schemas/v1'
import { createMeeting } from '../../../../../v1/operations'

export default defineEventHandler(async (event) => {
  const auth = requireApiAuth(event)
  const { key } = readValidatedParams(event, v1ProjectParamsSchema)
  const input = await readValidatedBody(event, v1CreateMeetingSchema)
  const meeting = await createMeeting(useDb(), auth, key, input)
  setResponseStatus(event, 201)
  return meeting
})
