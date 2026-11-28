import type { InternalApi } from 'nitropack/types'
import type { CreateAgentInput, UpdateAgentInput } from '#shared/schemas/agents'

export type AgentItem = InternalApi['/api/workspaces/:workspaceId/agents']['get'][number]

export function useAgents() {
  const { workspaceId, base } = useWorkspaceApi()
  const { data: agents, refresh } = useFetch(() => `${base.value}/agents`, {
    key: computed(() => `agents-${workspaceId.value}`),
    default: () => [],
    immediate: !!workspaceId.value,
    watch: [workspaceId]
  })

  useActivityEvents((event) => {
    if (event.entityType === 'agent') {
      refresh()
    }
  })

  async function create(input: CreateAgentInput) {
    const agent = await $fetch(`${base.value}/agents`, { method: 'POST', body: input })
    await refresh()
    return agent
  }

  async function update(agentId: string, input: UpdateAgentInput) {
    await $fetch(`${base.value}/agents/${agentId}`, { method: 'PATCH', body: input })
    await refresh()
  }

  async function regenerateToken(agentId: string) {
    return $fetch(`${base.value}/agents/${agentId}/token`, { method: 'POST' })
  }

  async function remove(agentId: string) {
    await $fetch(`${base.value}/agents/${agentId}`, { method: 'DELETE' })
    await refresh()
  }

  return { agents, refresh, create, update, regenerateToken, remove }
}
