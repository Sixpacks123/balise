import { defineEventHandler, readValidatedBody, setResponseStatus } from 'nuxt/server'
import { agentParamsSchema, updateAgentSchema } from '#shared/schemas/agents'
import { updateAgent } from '../../../../services/agents'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, agentId } = readValidatedParams(event, agentParamsSchema)
  const input = await readValidatedBody(event, updateAgentSchema)
  await updateAgent(useDb(), user.id, workspaceId, agentId, input)
  setResponseStatus(event, 204)
})
