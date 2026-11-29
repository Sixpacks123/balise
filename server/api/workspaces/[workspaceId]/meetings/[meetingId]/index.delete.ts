import { defineEventHandler } from 'nuxt/server'
import { meetingParamsSchema } from '#shared/schemas/meetings'
import { deleteMeeting } from '../../../../../services/meetings'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, meetingId } = readValidatedParams(event, meetingParamsSchema)
  await deleteMeeting(useDb(), user.id, workspaceId, meetingId)
  return { ok: true }
})
