import { defineEventHandler, setResponseStatus } from 'nuxt/server'
import { templateParamsSchema } from '#shared/schemas/templates'
import { deleteProjectTemplate } from '../../../../../services/templates'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, templateId } = readValidatedParams(event, templateParamsSchema)
  await deleteProjectTemplate(useDb(), user.id, workspaceId, templateId)
  setResponseStatus(event, 204)
})
