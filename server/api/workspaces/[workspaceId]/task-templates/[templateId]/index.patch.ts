import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { templateParamsSchema, updateTaskTemplateSchema } from '#shared/schemas/templates'
import { updateTaskTemplate } from '../../../../../services/templates'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, templateId } = readValidatedParams(event, templateParamsSchema)
  const input = await readValidatedBody(event, updateTaskTemplateSchema)
  return updateTaskTemplate(useDb(), user.id, workspaceId, templateId, input)
})
