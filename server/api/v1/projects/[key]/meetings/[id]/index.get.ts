import { defineEventHandler } from 'nuxt/server'
import { v1MeetingParamsSchema } from '#shared/schemas/v1'
import { getMeeting } from '../../../../../../v1/operations'

export default defineEventHandler(async (event) => {
  const auth = requireApiAuth(event)
  const { key, id } = readValidatedParams(event, v1MeetingParamsSchema)
  return getMeeting(useDb(), auth, key, id)
})
