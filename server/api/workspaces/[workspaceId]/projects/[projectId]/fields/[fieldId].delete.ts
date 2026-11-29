import { defineEventHandler } from 'nuxt/server'
import { fieldParamsSchema } from '#shared/schemas/fields'
import { deleteField } from '../../../../../../services/fields'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, projectId, fieldId } = readValidatedParams(event, fieldParamsSchema)
  await deleteField(useDb(), user.id, workspaceId, projectId, fieldId)
  return { ok: true }
})
