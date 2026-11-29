import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { templateParamsSchema, updateProjectTemplateSchema } from '#shared/schemas/templates'
import { updateProjectTemplate } from '../../../../../services/templates'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, templateId } = readValidatedParams(event, templateParamsSchema)
  const input = await readValidatedBody(event, updateProjectTemplateSchema)
  return updateProjectTemplate(useDb(), user.id, workspaceId, templateId, input)
})
