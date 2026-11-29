import { defineEventHandler } from 'nuxt/server'
import { agentParamsSchema } from '#shared/schemas/agents'
import { regenerateAgentToken } from '../../../../../services/agents'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, agentId } = readValidatedParams(event, agentParamsSchema)
  const token = await regenerateAgentToken(useDb(), user.id, workspaceId, agentId)
  await audit(event, { actorId: user.id, action: 'token.created', targetType: 'agent', targetId: agentId, data: { workspaceId } })
  return token
})
