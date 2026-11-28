import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { createTokenSchema, workspaceParamsSchema } from '#shared/schemas/workspaces'
import { createApiToken } from '../../../../services/tokens'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId } = readValidatedParams(event, workspaceParamsSchema)
  const input = await readValidatedBody(event, createTokenSchema)
  return createApiToken(useDb(), user.id, workspaceId, input)
})
