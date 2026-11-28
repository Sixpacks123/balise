import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { fieldParamsSchema, updateFieldSchema } from '#shared/schemas/fields'
import { updateField } from '../../../../../../services/fields'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, projectId, fieldId } = readValidatedParams(event, fieldParamsSchema)
  const input = await readValidatedBody(event, updateFieldSchema)
  return updateField(useDb(), user.id, workspaceId, projectId, fieldId, input)
})
