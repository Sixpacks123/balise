import { refDebounced } from '@vueuse/core'

export function useTaskRelations(taskId: MaybeRefOrGetter<string | undefined>) {
  const { base } = useWorkspaceApi()
  const url = computed((): `/api/workspaces/${string}/tasks/${string}/relations` => `${base.value}/tasks/${toValue(taskId)}/relations`)
  const { data: relations, refresh } = useFetch(url, {
    default: () => ({ related: [], duplicateOf: null, duplicates: [] }),
    immediate: !!toValue(taskId),
    watch: false
  })
  watch(() => toValue(taskId), id => id && refresh())

  useActivityEvents((event) => {
    if (toValue(taskId) && event.entityType === 'task') refresh()
  })

  async function relate(otherId: string) {
    relations.value = await $fetch(`${url.value}/related`, { method: 'POST', body: { taskId: otherId } })
  }

  async function unrelate(otherId: string) {
    relations.value = await $fetch(`${url.value}/${otherId}`, { method: 'DELETE' })
  }

  async function markDuplicate(originalId: string) {
    relations.value = await $fetch(`${url.value}/duplicate`, { method: 'POST', body: { taskId: originalId } })
  }

  return { relations, relate, unrelate, markDuplicate }
}

/** Tasks that look like the title being typed, to avoid creating a duplicate. */
export function useSimilarTasks(title: MaybeRefOrGetter<string>) {
  const { base } = useWorkspaceApi()
  const debounced = refDebounced(computed(() => toValue(title).trim()), 400)
  const { data: similar, execute, clear } = useFetch(() => `${base.value}/tasks/similar`, {
    query: { title: debounced },
    default: () => [],
    server: false,
    immediate: false,
    watch: false
  })
  watch(debounced, value => value.length >= 3 ? execute() : clear())
  return { similar }
}
