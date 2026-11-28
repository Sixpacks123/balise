import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { createTokenSchema, workspaceParamsSchema } from '#shared/schemas/workspaces'
import { createApiToken } from '../../../../services/tokens'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId } = readValidatedParams(event, workspaceParamsSchema)
  const input = await readValidatedBody(event, createTokenSchema)
  const token = await createApiToken(useDb(), user.id, workspaceId, input)
  await audit(event, { actorId: user.id, action: 'token.created', targetType: 'token', targetId: token.id, data: { workspaceId, name: token.name, scopes: token.scopes } })
  return token
})
