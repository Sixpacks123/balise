/** The task the signed-in user works on now, in the current workspace. Null when nothing is in focus. */
export function useFocus() {
  const { workspaceId, base } = useWorkspaceApi()
  const { user } = useUserSession()
  const { data: focus, refresh, status } = useFetch(() => `${base.value}/focus`, {
    key: computed(() => `focus-${workspaceId.value}`),
    default: () => null,
    immediate: !!workspaceId.value
  })

  // A task finished elsewhere, or a project made private, leaves the focus.
  useActivityEvents((event) => {
    if ((event.entityType === 'focus' && event.entityId === user.value?.id)
      || (event.entityType === 'task' && event.entityId === focus.value?.taskId)
      || (event.entityType === 'project' && event.entityId === focus.value?.projectId)) refresh()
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
