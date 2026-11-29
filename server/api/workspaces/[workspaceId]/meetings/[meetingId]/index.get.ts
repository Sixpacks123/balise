import { defineEventHandler } from 'nuxt/server'
import { meetingParamsSchema } from '#shared/schemas/meetings'
import { getMeeting } from '../../../../../services/meetings'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, meetingId } = readValidatedParams(event, meetingParamsSchema)
  return getMeeting(useDb(), user.id, workspaceId, meetingId)
})
