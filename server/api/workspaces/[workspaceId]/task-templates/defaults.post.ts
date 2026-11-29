import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { defaultTaskTemplatesSchema } from '#shared/schemas/templates'
import { workspaceParamsSchema } from '#shared/schemas/workspaces'
import { addDefaultTaskTemplates } from '../../../../services/templates'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId } = readValidatedParams(event, workspaceParamsSchema)
  const { locale } = await readValidatedBody(event, defaultTaskTemplatesSchema)
  return addDefaultTaskTemplates(useDb(), user.id, workspaceId, locale)
})
