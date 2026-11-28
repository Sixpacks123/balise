import type { TaskPriority, TaskStatus } from '#shared/schemas/tasks'

export const statusMeta: Record<TaskStatus, { label: string, icon: string }> = {
  backlog: { label: 'Backlog', icon: 'i-lucide-circle-dashed' },
  todo: { label: 'Todo', icon: 'i-lucide-circle' },
  in_progress: { label: 'In progress', icon: 'i-lucide-circle-dot' },
  in_review: { label: 'In review', icon: 'i-lucide-circle-arrow-right' },
  done: { label: 'Done', icon: 'i-lucide-circle-check' },
  canceled: { label: 'Canceled', icon: 'i-lucide-circle-x' }
}

export const priorityMeta: Record<TaskPriority, { label: string, icon: string }> = {
  none: { label: 'No priority', icon: 'i-lucide-minus' },
  low: { label: 'Low', icon: 'i-lucide-signal-low' },
  medium: { label: 'Medium', icon: 'i-lucide-signal-medium' },
  high: { label: 'High', icon: 'i-lucide-signal-high' },
  urgent: { label: 'Urgent', icon: 'i-lucide-circle-alert' }
}
