import { defineEventHandler, setResponseStatus } from 'nuxt/server'
import { agentParamsSchema } from '#shared/schemas/agents'
import { deleteAgent } from '../../../../services/agents'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, agentId } = readValidatedParams(event, agentParamsSchema)
  await deleteAgent(useDb(), user.id, workspaceId, agentId)
  await audit(event, { actorId: user.id, action: 'token.revoked', targetType: 'agent', targetId: agentId, data: { workspaceId } })
  setResponseStatus(event, 204)
})
