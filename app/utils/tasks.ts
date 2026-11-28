import type { TaskFilter } from '#shared/schemas/planning'
import type { TaskPriority, TaskStatus } from '#shared/schemas/tasks'

// The label getter reads the current locale, so labels follow a language change.
function meta(key: string, icon: string) {
  return { icon, get label() {
    return useNuxtApp().$i18n.t(key)
  } }
}

export const statusMeta: Record<TaskStatus, { label: string, icon: string }> = {
  backlog: meta('tasks.status.backlog', 'i-lucide-circle-dashed'),
  todo: meta('tasks.status.todo', 'i-lucide-circle'),
  in_progress: meta('tasks.status.in_progress', 'i-lucide-circle-dot'),
  in_review: meta('tasks.status.in_review', 'i-lucide-circle-arrow-right'),
  done: meta('tasks.status.done', 'i-lucide-circle-check'),
  canceled: meta('tasks.status.canceled', 'i-lucide-circle-x')
}

export const priorityMeta: Record<TaskPriority, { label: string, icon: string }> = {
  none: meta('tasks.priority.none', 'i-lucide-minus'),
  low: meta('tasks.priority.low', 'i-lucide-signal-low'),
  medium: meta('tasks.priority.medium', 'i-lucide-signal-medium'),
  high: meta('tasks.priority.high', 'i-lucide-signal-high'),
  urgent: meta('tasks.priority.urgent', 'i-lucide-circle-alert')
}

export function taskPath(ref: string) {
  const [key, number] = ref.split('-')
  return `/projects/${key}/tasks/${number}`
}

const finished: TaskStatus[] = ['done', 'canceled']

export function openBlockers<T extends { status: TaskStatus }>(task: { blockedBy: T[] }) {
  return task.blockedBy.filter(blocker => !finished.includes(blocker.status))
}

export function filterTasks<T extends TaskItem>(tasks: T[], filter: TaskFilter & { projectId?: string }) {
  const q = filter.q?.toLowerCase()
  return tasks.filter(task =>
    (!q || task.title.toLowerCase().includes(q) || task.ref.toLowerCase() === q)
    && (!filter.projectId || task.projectId === filter.projectId)
    && (!filter.status?.length || filter.status.includes(task.status))
    && (!filter.assigneeId || task.assigneeId === filter.assigneeId)
    && (!filter.labelId || task.labelIds.includes(filter.labelId))
    && (!filter.milestoneId || task.milestoneId === filter.milestoneId)
    && (!filter.cycleId || task.cycleId === filter.cycleId)
    && (!filter.releaseId || task.releaseIds.includes(filter.releaseId))
  )
}
