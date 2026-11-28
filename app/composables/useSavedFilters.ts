import type { InternalApi } from 'nitropack/types'
import type { TaskFilter } from '#shared/schemas/planning'

export type SavedFilterItem = InternalApi['/api/workspaces/:workspaceId/saved-filters']['get'][number]

export function useSavedFilters(projectId: MaybeRefOrGetter<string | undefined>) {
  const { base } = useWorkspaceApi()
  const { data: savedFilters, refresh } = useFetch(() => `${base.value}/saved-filters`, {
    query: computed(() => ({ projectId: toValue(projectId) })),
    default: () => [],
    immediate: !!toValue(projectId),
    watch: [() => toValue(projectId)]
  })

  async function save(name: string, filter: TaskFilter) {
    await $fetch(`${base.value}/saved-filters`, { method: 'POST', body: { projectId: toValue(projectId), name, filter } })
    await refresh()
  }

  async function remove(id: string) {
    await $fetch(`${base.value}/saved-filters/${id}`, { method: 'DELETE' })
    await refresh()
  }

  return { savedFilters, save, remove }
}
