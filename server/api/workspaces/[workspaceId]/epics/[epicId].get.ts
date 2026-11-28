import { defineEventHandler } from 'nuxt/server'
import { epicParamsSchema } from '#shared/schemas/epics'
import { getEpic } from '../../../../services/epics'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, epicId } = readValidatedParams(event, epicParamsSchema)
  return getEpic(useDb(), user.id, workspaceId, epicId)
})
