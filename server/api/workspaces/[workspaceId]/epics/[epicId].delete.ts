import { defineEventHandler } from 'nuxt/server'
import { epicParamsSchema } from '#shared/schemas/epics'
import { deleteEpic } from '../../../../services/epics'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, epicId } = readValidatedParams(event, epicParamsSchema)
  await deleteEpic(useDb(), user.id, workspaceId, epicId)
  return { ok: true }
})
