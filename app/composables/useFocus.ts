/** The task the signed-in user works on now, in the current workspace. Null when nothing is in focus. */
export function useFocus() {
  const { workspaceId, base } = useWorkspaceApi()
  const { user } = useUserSession()
  const { data: focus, refresh, status } = useFetch(() => `${base.value}/focus`, {
    key: computed(() => `focus-${workspaceId.value}`),
    default: () => null,
    immediate: !!workspaceId.value,
    watch: [workspaceId]
  })

  // A task finished elsewhere leaves the focus.
  useActivityEvents((event) => {
    if ((event.entityType === 'focus' && event.entityId === user.value?.id) || (event.entityType === 'task' && event.entityId === focus.value?.taskId)) refresh()
  })

  async function start(taskId: string) {
    await $fetch(`${base.value}/focus`, { method: 'PUT', body: { taskId } })
    await refresh()
  }

  async function leave() {
    await $fetch(`${base.value}/focus`, { method: 'DELETE' })
    await refresh()
  }

  return { focus, status, start, leave }
}
