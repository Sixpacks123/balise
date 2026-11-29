import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { createProjectTemplateSchema } from '#shared/schemas/templates'
import { workspaceParamsSchema } from '#shared/schemas/workspaces'
import { createProjectTemplate } from '../../../../services/templates'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId } = readValidatedParams(event, workspaceParamsSchema)
  const input = await readValidatedBody(event, createProjectTemplateSchema)
  return createProjectTemplate(useDb(), user.id, workspaceId, input)
})
