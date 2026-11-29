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
  const { data: tasks, refresh, status } = useFetch(() => `${base.value}/tasks`, {
    key: computed(() => `tasks-${workspaceId.value}-${toValue(projectId)}`),
    query: computed(() => ({ projectId: toValue(projectId) === 'all' ? undefined : toValue(projectId), limit: 500 })),
    default: () => [],
    immediate: !!toValue(projectId) && !!workspaceId.value,
    watch: [() => toValue(projectId), workspaceId]
  })

  useActivityEvents((event) => {
    // A project change can clear field values, when an option or a custom field is removed.
    const project = event.entityType === 'project' && [event.entityId, 'all'].includes(toValue(projectId) ?? '')
    if (event.entityType === 'task' || project) refresh()
  })

  async function create(input: CreateTaskInput) {
    const task = await $fetch(`${base.value}/tasks`, { method: 'POST', body: input })
    await refresh()
    return task
  }

  // A string URL: `/tasks/${id}` would also match the `/tasks/export` route type.
  const taskUrl = (id: string): string => `${base.value}/tasks/${id}`

  async function update(task: TaskItem, changes: TaskChanges) {
    Object.assign(task, { ...changes, ...(changes.fields && { fields: { ...task.fields, ...changes.fields } }) })
    try {
      Object.assign(task, await $fetch<TaskItem>(taskUrl(task.id), { method: 'PATCH', body: changes }))
    } catch (error) {
      toast.add({ title: errorMessage(error), color: 'error' })
      await refresh()
    }
  }

  async function remove(id: string) {
    await $fetch(taskUrl(id), { method: 'DELETE' })
    await refresh()
  }

  async function updateMany(taskIds: string[], changes: BulkTaskChanges) {
    await $fetch(`${base.value}/tasks/bulk`, { method: 'PATCH', body: { ...changes, taskIds } })
    await refresh()
  }

  async function removeMany(taskIds: string[]) {
    await $fetch(`${base.value}/tasks/bulk`, { method: 'DELETE', body: { taskIds } })
    await refresh()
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
