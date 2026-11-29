import type { InternalApi } from 'nitropack/types'
import type { CreateDecisionInput, CreateRiskInput, UpdateDecisionInput, UpdateRiskInput } from '#shared/schemas/registers'

export type RiskItem = InternalApi['/api/workspaces/:workspaceId/risks']['get'][number]
export type DecisionItem = InternalApi['/api/workspaces/:workspaceId/decisions']['get'][number]

export function useRisks(projectId: MaybeRefOrGetter<string | undefined>) {
  const { workspaceId, base } = useWorkspaceApi()
  const { data: risks, refresh } = useFetch(() => `${base.value}/risks`, {
    key: computed(() => `risks-${workspaceId.value}-${toValue(projectId)}`),
    query: computed(() => ({ projectId: toValue(projectId) })),
    default: () => [],
    immediate: !!toValue(projectId),
    watch: [() => toValue(projectId)]
  })

  useActivityEvents((event) => {
    if (toValue(projectId) && ['risk', 'task'].includes(event.entityType)) refresh()
  })

  async function create(input: Omit<CreateRiskInput, 'projectId'>) {
    await $fetch(`${base.value}/risks`, { method: 'POST', body: { ...input, projectId: toValue(projectId) } })
    await refresh()
  }

  async function update(id: string, input: UpdateRiskInput) {
    await $fetch(`${base.value}/risks/${id}`, { method: 'PATCH', body: input })
    await refresh()
  }

  async function remove(id: string) {
    await $fetch(`${base.value}/risks/${id}`, { method: 'DELETE' })
    await refresh()
  }

  async function createTask(id: string) {
    const risk = await $fetch(`${base.value}/risks/${id}/task`, { method: 'POST' })
    await refresh()
    return risk
  }

  return { risks, create, update, remove, createTask }
}

export function useDecisions(projectId: MaybeRefOrGetter<string | undefined>) {
  const { workspaceId, base } = useWorkspaceApi()
  const { data: decisions, refresh } = useFetch(() => `${base.value}/decisions`, {
    key: computed(() => `decisions-${workspaceId.value}-${toValue(projectId)}`),
    query: computed(() => ({ projectId: toValue(projectId) })),
    default: () => [],
    immediate: !!toValue(projectId),
    watch: [() => toValue(projectId)]
  })

  useActivityEvents((event) => {
    if (toValue(projectId) && ['decision', 'task'].includes(event.entityType)) refresh()
  })

  async function create(input: Omit<CreateDecisionInput, 'projectId'>) {
    await $fetch(`${base.value}/decisions`, { method: 'POST', body: { ...input, projectId: toValue(projectId) } })
    await refresh()
  }

  async function update(id: string, input: UpdateDecisionInput) {
    await $fetch(`${base.value}/decisions/${id}`, { method: 'PATCH', body: input })
    await refresh()
  }

  async function remove(id: string) {
    await $fetch(`${base.value}/decisions/${id}`, { method: 'DELETE' })
    await refresh()
  }

  return { decisions, create, update, remove }
}
