import * as z from 'zod'

/** What an agent token may do: read only, work on tasks, or also manage the project (planning, labels, deletion, releases). */
export const agentAccesses = ['read', 'contribute', 'manage'] as const

export type AgentAccess = typeof agentAccesses[number]

/** Tools an MCP client is offered: a short list for coding or for planning, or all of them. */
export const toolProfiles = ['full', 'developer', 'planning'] as const

export type ToolProfile = typeof toolProfiles[number]

const agentFields = z.object({
  name: z.string().trim().min(1).max(100),
  access: z.enum(agentAccesses),
  toolProfile: z.enum(toolProfiles),
  projectIds: z.array(z.uuid()).max(200).nullable().describe('Projects the agent can see, or null for every project its owner can see')
})

export const createAgentSchema = agentFields.extend({
  access: agentFields.shape.access.default('contribute'),
  toolProfile: agentFields.shape.toolProfile.default('full'),
  projectIds: agentFields.shape.projectIds.default(null)
})

/** Without defaults: only the given fields change. */
export const updateAgentSchema = agentFields.partial()

export const agentParamsSchema = z.object({
  workspaceId: z.uuid(),
  agentId: z.uuid()
})

export type CreateAgentInput = z.input<typeof createAgentSchema>
export type UpdateAgentInput = z.input<typeof updateAgentSchema>
