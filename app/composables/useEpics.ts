import type { InternalApi } from 'nitropack/types'
import type { CreateEpicInput, UpdateEpicInput } from '#shared/schemas/epics'

export type EpicItem = InternalApi['/api/workspaces/:workspaceId/epics']['get'][number]

export function useEpics(projectId: MaybeRefOrGetter<string | undefined>) {
  const { workspaceId, base } = useWorkspaceApi()
  const { data: epics, refresh } = useFetch(() => `${base.value}/epics`, {
    key: computed(() => `epics-${workspaceId.value}-${toValue(projectId)}`),
    query: computed(() => ({ projectId: toValue(projectId) })),
    default: () => [],
    immediate: !!toValue(projectId),
    watch: [() => toValue(projectId)]
  })

  useActivityEvents((event) => {
    if (toValue(projectId) && ['epic', 'task', 'label'].includes(event.entityType)) refresh()
  })

  async function create(input: CreateEpicInput) {
    const epic = await $fetch(`${base.value}/epics`, { method: 'POST', body: input })
    await refresh()
    return epic
  }

  async function update(id: string, input: UpdateEpicInput) {
    await $fetch(`${base.value}/epics/${id}`, { method: 'PATCH', body: input })
    await refresh()
  }

  async function remove(id: string) {
    await $fetch(`${base.value}/epics/${id}`, { method: 'DELETE' })
    await refresh()
  }

  return { epics, refresh, create, update, remove }
}

export function useEpic(epicId: MaybeRefOrGetter<string | undefined>) {
  const { base } = useWorkspaceApi()
  const { data: epic, refresh, clear } = useFetch(() => `${base.value}/epics/${toValue(epicId)}`, {
    immediate: !!toValue(epicId),
    watch: false
  })
  watch(() => toValue(epicId), id => id ? refresh() : clear())

  useActivityEvents((event) => {
    if (toValue(epicId) && (event.entityType === 'epic' || event.entityType === 'task')) refresh()
  })

  return { epic, refresh }
}
