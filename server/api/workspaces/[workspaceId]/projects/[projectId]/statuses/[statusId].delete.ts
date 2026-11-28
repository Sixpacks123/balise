import { defineEventHandler, getValidatedQuery } from 'nuxt/server'
import { deleteStatusSchema, statusParamsSchema } from '#shared/schemas/tasks'
import { deleteStatus } from '../../../../../../services/statuses'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, projectId, statusId } = readValidatedParams(event, statusParamsSchema)
  const { replacementId } = await getValidatedQuery(event, deleteStatusSchema)
  await deleteStatus(useDb(), user.id, workspaceId, projectId, statusId, replacementId)
  return { ok: true }
})
