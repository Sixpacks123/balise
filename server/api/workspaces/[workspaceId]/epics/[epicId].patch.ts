import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { epicParamsSchema, updateEpicSchema } from '#shared/schemas/epics'
import { updateEpic } from '../../../../services/epics'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, epicId } = readValidatedParams(event, epicParamsSchema)
  const input = await readValidatedBody(event, updateEpicSchema)
  return updateEpic(useDb(), user.id, workspaceId, epicId, input)
})
