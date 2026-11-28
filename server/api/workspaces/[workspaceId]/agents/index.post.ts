import { defineEventHandler, readValidatedBody, setResponseStatus } from 'nuxt/server'
import { createAgentSchema } from '#shared/schemas/agents'
import { workspaceParamsSchema } from '#shared/schemas/workspaces'
import { createAgent } from '../../../../services/agents'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId } = readValidatedParams(event, workspaceParamsSchema)
  const input = await readValidatedBody(event, createAgentSchema)
  const agent = await createAgent(useDb(), user.id, workspaceId, input)
  await audit(event, { actorId: user.id, action: 'token.created', targetType: 'agent', targetId: agent.id, data: { workspaceId, agent: agent.name, access: agent.access } })
  setResponseStatus(event, 201)
  return agent
})
