export function useActivity(workspaceId: MaybeRefOrGetter<string>) {
  const { data: entries, refresh } = useFetch(() => `/api/workspaces/${toValue(workspaceId)}/activity`, { default: () => [] })

  useActivityEvents(() => refresh())

  return { entries }
}

export function useTaskActivity(taskId: MaybeRefOrGetter<string | undefined>) {
  const { base } = useWorkspaceApi()
  const { data: entries, refresh } = useFetch(() => `${base.value}/activity`, {
    query: computed(() => ({ taskId: toValue(taskId), limit: 100 })),
    default: () => [],
    immediate: !!toValue(taskId),
    watch: false
  })
  watch(() => toValue(taskId), id => id && refresh())

  useActivityEvents((event) => {
    if (event.entityType === 'task' && event.entityId === toValue(taskId)) refresh()
  })

  return { entries }
}
