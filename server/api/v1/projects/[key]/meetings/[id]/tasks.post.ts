import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { v1MeetingParamsSchema, v1MeetingTasksSchema } from '#shared/schemas/v1'
import { meetingToTasks } from '../../../../../../v1/operations'

export default defineEventHandler(async (event) => {
  const auth = requireApiAuth(event)
  const { key, id } = readValidatedParams(event, v1MeetingParamsSchema)
  const { actions } = await readValidatedBody(event, v1MeetingTasksSchema)
  return meetingToTasks(useDb(), auth, key, id, actions)
})
