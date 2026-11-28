import type { InternalApi } from 'nitropack/types'
import type { CreateLabelInput } from '#shared/schemas/tasks'

export type LabelItem = InternalApi['/api/workspaces/:workspaceId/labels']['get'][number]

export function useLabels() {
  const { workspaceId, base } = useWorkspaceApi()
  const { data: labels, refresh } = useFetch(() => `${base.value}/labels`, {
    key: computed(() => `labels-${workspaceId.value}`),
    default: () => [],
    immediate: !!workspaceId.value,
    watch: [workspaceId]
  })

  useActivityEvents((event) => {
    if (event.entityType === 'label') refresh()
  })

  async function create(input: CreateLabelInput) {
    await $fetch(`${base.value}/labels`, { method: 'POST', body: input })
    await refresh()
  }

  async function remove(id: string) {
    await $fetch(`${base.value}/labels/${id}`, { method: 'DELETE' })
    await refresh()
  }

  return { labels, refresh, create, remove }
}
