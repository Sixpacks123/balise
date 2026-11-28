import type { TaskPriority, TaskStatus } from '#shared/schemas/tasks'

export type TaskItem = {
  id: string
  ref: string
  projectId: string
  number: number
  parentId: string | null
  parentRef: string | null
  title: string
  description: string
  status: TaskStatus
  priority: TaskPriority
  assigneeId: string | null
  milestoneId: string | null
  cycleId: string | null
  dueDate: string | null
  position: number
  labelIds: string[]
  releaseIds: string[]
  updatedAt: string
}

export type TaskChanges = Partial<Pick<TaskItem, 'parentId' | 'title' | 'description' | 'status' | 'priority' | 'assigneeId' | 'dueDate' | 'labelIds' | 'milestoneId' | 'cycleId' | 'releaseIds' | 'position'>>

export function useTasks(projectId: MaybeRefOrGetter<string | undefined>) {
  const { current } = useWorkspaces()
  const toast = useToast()
  const base = computed(() => `/api/workspaces/${current.value?.id}/tasks`)

  const { data: tasks, refresh, status } = useFetch<TaskItem[]>(base, {
    query: computed(() => ({ projectId: toValue(projectId), limit: 500 })),
    default: () => [],
    immediate: !!toValue(projectId),
    watch: [() => toValue(projectId)]
  })

  useActivityEvents((event) => {
    if (event.entityType === 'task') {
      refresh()
    }
  })

  async function update(task: TaskItem, changes: TaskChanges) {
    Object.assign(task, changes)
    try {
      Object.assign(task, await $fetch<TaskItem>(`${base.value}/${task.id}`, { method: 'PATCH', body: changes }))
    } catch (error) {
      toast.add({ title: errorMessage(error), color: 'error' })
      await refresh()
    }
  }

  return { tasks, refresh, status, update }
}
