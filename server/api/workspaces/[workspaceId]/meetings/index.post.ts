import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { createMeetingSchema } from '#shared/schemas/meetings'
import { workspaceParamsSchema } from '#shared/schemas/workspaces'
import { createMeeting } from '../../../../services/meetings'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId } = readValidatedParams(event, workspaceParamsSchema)
  const input = await readValidatedBody(event, createMeetingSchema)
  return createMeeting(useDb(), user.id, workspaceId, input)
})
