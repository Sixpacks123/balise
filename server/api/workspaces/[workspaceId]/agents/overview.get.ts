import { defineEventHandler } from 'nuxt/server'
import { workspaceParamsSchema } from '#shared/schemas/workspaces'
import { getAgentsOverview } from '../../../../services/agents'
import { toolListBytes } from '../../../../v1/mcp'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId } = readValidatedParams(event, workspaceParamsSchema)
  const agents = await getAgentsOverview(useDb(), user.id, workspaceId)
  return agents.map(agent => ({ ...agent, toolListBytes: toolListBytes(agent.access) }))
})
