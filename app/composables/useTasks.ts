import type { InternalApi } from 'nitropack/types'
import type { BulkTaskChanges, CreateTaskInput, UpdateTaskInput } from '#shared/schemas/tasks'

export type TaskItem = InternalApi['/api/workspaces/:workspaceId/tasks']['get'][number]
export type TaskChanges = UpdateTaskInput

/**
 * Tasks of a project, or of every project of the workspace with `'all'`.
 * Nothing is fetched while the project id is still undefined.
 */
export function useTasks(projectId: MaybeRefOrGetter<string | 'all' | undefined>) {
  const { workspaceId, base } = useWorkspaceApi()
  const toast = useToast()
  const { t } = useI18n()
  const { data: tasks, refresh, status } = useFetch(() => `${base.value}/tasks`, {
    key: computed(() => `tasks-${workspaceId.value}-${toValue(projectId)}`),
    query: computed(() => ({ projectId: toValue(projectId) === 'all' ? undefined : toValue(projectId), limit: 500 })),
    default: () => [],
    immediate: !!toValue(projectId) && !!workspaceId.value,
    watch: [() => toValue(projectId), workspaceId]
  })

  useActivityEvents((event) => {
    if (event.entityType === 'task') refresh()
  })

  async function create(input: CreateTaskInput) {
    const task = await $fetch(`${base.value}/tasks`, { method: 'POST', body: input })
    await refresh()
    return task
  }

  // A string URL: `/tasks/${id}` would also match the `/tasks/export` route type.
  const taskUrl = (id: string): string => `${base.value}/tasks/${id}`

  /** For a few seconds after a change, the toast offers to undo it. */
  function offerUndo(title: string, undo: () => Promise<unknown>) {
    toast.add({
      title,
      duration: 8000,
      actions: [{
        label: t('common.undo'),
        icon: 'i-lucide-undo-2',
        color: 'neutral',
        variant: 'outline',
        onClick: () => undo().catch(error => toast.add({ title: errorMessage(error), color: 'error' }))
      }]
    })
  }

  /**
   * A status change can be undone by setting the previous status and position back, while the task still has the status it set.
   * Not done on a recurring task, which has already created the next occurrence.
   */
  async function update(task: TaskItem, changes: TaskChanges) {
    const before = { status: task.status, position: task.position, recurrence: task.recurrence }
    Object.assign(task, changes)
    try {
      Object.assign(task, await $fetch<TaskItem>(taskUrl(task.id), { method: 'PATCH', body: changes }))
    } catch (error) {
      toast.add({ title: errorMessage(error), color: 'error' })
      await refresh()
      return
    }
    if (changes.status && changes.status !== before.status && !(changes.status === 'done' && before.recurrence)) {
      const status = changes.status
      offerUndo(t('tasks.statusChanged', { status: statusMeta[status].label }), async () => {
        const current = tasks.value.find(item => item.id === task.id)
        if (current?.status !== status) {
          toast.add({ title: t('tasks.undoStale'), color: 'info' })
          return
        }
        const back: TaskChanges = { status: before.status, ...(changes.position !== undefined && { position: before.position }) }
        Object.assign(current, back, await $fetch<TaskItem>(taskUrl(task.id), { method: 'PATCH', body: back }))
      })
    }
  }

  async function restore(taskIds: string[]) {
    await $fetch(`${base.value}/trash/restore`, { method: 'POST', body: { taskIds } })
    await refresh()
  }

  async function remove(id: string) {
    await $fetch(taskUrl(id), { method: 'DELETE' })
    await refresh()
    offerUndo(t('tasks.trashed', 1), () => restore([id]))
  }

  async function updateMany(taskIds: string[], changes: BulkTaskChanges) {
    await $fetch(`${base.value}/tasks/bulk`, { method: 'PATCH', body: { ...changes, taskIds } })
    await refresh()
  }

  async function removeMany(taskIds: string[]) {
    await $fetch(`${base.value}/tasks/bulk`, { method: 'DELETE', body: { taskIds } })
    await refresh()
    offerUndo(t('tasks.trashed', { count: taskIds.length }, taskIds.length), () => restore(taskIds))
  }

  return { tasks, refresh, status, create, update, remove, updateMany, removeMany }
}

export function useTaskComments(taskId: MaybeRefOrGetter<string | undefined>) {
  const { base } = useWorkspaceApi()
  const url = computed((): `/api/workspaces/${string}/tasks/${string}/comments` => `${base.value}/tasks/${toValue(taskId)}/comments`)
  const { data: comments, refresh } = useFetch(url, {
    default: () => [],
    immediate: !!toValue(taskId),
    watch: false
  })
  watch(() => toValue(taskId), id => id && refresh())

  useActivityEvents((event) => {
    if (event.entityType === 'comment' && toValue(taskId)) refresh()
  })

  async function add(body: string) {
    await $fetch(url.value, { method: 'POST', body: { body } })
    await refresh()
  }

  async function remove(id: string) {
    await $fetch(`${url.value}/${id}`, { method: 'DELETE' })
    await refresh()
  }

  return { comments, add, remove }
}
