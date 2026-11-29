import { defineEventHandler, getValidatedQuery } from 'nuxt/server'
import { meetingQuerySchema } from '#shared/schemas/meetings'
import { workspaceParamsSchema } from '#shared/schemas/workspaces'
import { listMeetings } from '../../../../services/meetings'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId } = readValidatedParams(event, workspaceParamsSchema)
  const { projectId } = await getValidatedQuery(event, meetingQuerySchema)
  return listMeetings(useDb(), user.id, workspaceId, projectId)
})
