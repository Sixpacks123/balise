import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { createFieldSchema } from '#shared/schemas/fields'
import { projectParamsSchema } from '#shared/schemas/projects'
import { createField } from '../../../../../../services/fields'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, projectId } = readValidatedParams(event, projectParamsSchema)
  const input = await readValidatedBody(event, createFieldSchema)
  return createField(useDb(), user.id, workspaceId, projectId, input)
})
