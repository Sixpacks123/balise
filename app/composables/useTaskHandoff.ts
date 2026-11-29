import type { HandoffInput } from '#shared/schemas/tasks'

/** The latest handoff of a task: what was done, the files touched, what is left and the pitfalls. */
export function useTaskHandoff(taskId: MaybeRefOrGetter<string | undefined>) {
  const { base } = useWorkspaceApi()
  const url = computed((): `/api/workspaces/${string}/tasks/${string}/handoff` => `${base.value}/tasks/${toValue(taskId)}/handoff`)
  const { data: handoff, refresh } = useFetch(url, {
    default: () => null,
    immediate: !!toValue(taskId),
    watch: false
  })
  watch(() => toValue(taskId), id => id && refresh())

  useActivityEvents((event) => {
    if (event.entityType === 'task' && event.entityId === toValue(taskId) && event.action === 'handoff_written') refresh()
  })

  async function save(input: HandoffInput) {
    handoff.value = await $fetch(url.value, { method: 'PUT', body: input })
  }

  return { handoff, save }
}
