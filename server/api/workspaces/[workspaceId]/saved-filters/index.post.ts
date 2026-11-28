import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { createSavedFilterSchema } from '#shared/schemas/planning'
import { workspaceParamsSchema } from '#shared/schemas/workspaces'
import { createSavedFilter } from '../../../../services/planning'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId } = readValidatedParams(event, workspaceParamsSchema)
  const input = await readValidatedBody(event, createSavedFilterSchema)
  return createSavedFilter(useDb(), user.id, workspaceId, input)
})
