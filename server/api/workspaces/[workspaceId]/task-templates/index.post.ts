import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { createTaskTemplateSchema } from '#shared/schemas/templates'
import { workspaceParamsSchema } from '#shared/schemas/workspaces'
import { createTaskTemplate } from '../../../../services/templates'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId } = readValidatedParams(event, workspaceParamsSchema)
  const input = await readValidatedBody(event, createTaskTemplateSchema)
  return createTaskTemplate(useDb(), user.id, workspaceId, input)
})
