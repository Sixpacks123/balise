import type { TaskStatus } from '#shared/schemas/tasks'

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

/**
 * What the focus screen shows: the task and its subtasks, loaded by id whatever the size of the project,
 * and the signed-in user's other open tasks to switch to.
 */
export function useFocusTask(taskId: MaybeRefOrGetter<string | undefined>) {
  const { workspaceId, base } = useWorkspaceApi()
  const { user } = useUserSession()
  // A string URL: `/tasks/${id}` would also match the `/tasks/export` route type.
  const taskUrl = (id: string | undefined): string => `${base.value}/tasks/${id}`
  const { data: task, refresh: refreshTask } = useFetch<TaskItem>(() => taskUrl(toValue(taskId)), {
    key: computed(() => `focus-task-${toValue(taskId)}`),
    immediate: !!toValue(taskId),
    watch: false
  })
  const { data: subtasks, refresh: refreshSubtasks } = useFetch(() => `${base.value}/tasks`, {
    key: computed(() => `focus-subtasks-${toValue(taskId)}`),
    query: computed(() => ({ parentId: toValue(taskId), limit: 500 })),
    default: () => [],
    immediate: !!toValue(taskId),
    watch: false
  })
  const { data: myTasks, refresh: refreshMine } = useWorkspaceFetch(() => `${base.value}/tasks`, {
    key: computed(() => `focus-mine-${workspaceId.value}`),
    query: computed(() => ({ assigneeId: user.value?.id, status: 'backlog,todo,in_progress,in_review', limit: 500 }))
  })

  function refresh() {
    return Promise.all([refreshTask(), refreshSubtasks(), refreshMine()])
  }
  watch(() => toValue(taskId), id => id && refresh())

  useActivityEvents((event) => {
    if (event.entityType === 'task' && toValue(taskId)) refresh()
  })

  async function setStatus(id: string, status: TaskStatus) {
    await $fetch(taskUrl(id), { method: 'PATCH', body: { status } })
    await refresh()
  }

  return { task, subtasks, myTasks, setStatus }
}
