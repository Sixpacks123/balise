import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { createExampleProjectSchema } from '#shared/schemas/onboarding'
import { workspaceParamsSchema } from '#shared/schemas/workspaces'
import { createExampleProject } from '../../../../services/onboarding'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId } = readValidatedParams(event, workspaceParamsSchema)
  const { locale } = await readValidatedBody(event, createExampleProjectSchema)
  return createExampleProject(useDb(), user.id, workspaceId, locale)
})
