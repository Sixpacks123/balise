import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { createMeetingTasksSchema, meetingParamsSchema } from '#shared/schemas/meetings'
import { createMeetingTasks } from '../../../../../services/meetings'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, meetingId } = readValidatedParams(event, meetingParamsSchema)
  const { actions } = await readValidatedBody(event, createMeetingTasksSchema)
  return createMeetingTasks(useDb(), user.id, workspaceId, meetingId, actions)
})
