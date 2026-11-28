import { taskPriorityLabels, taskStatusLabels, type TaskPriority, type TaskStatus } from '#shared/schemas/tasks'

export const statusMeta: Record<TaskStatus, { label: string, icon: string }> = {
  backlog: { label: taskStatusLabels.backlog, icon: 'i-lucide-circle-dashed' },
  todo: { label: taskStatusLabels.todo, icon: 'i-lucide-circle' },
  in_progress: { label: taskStatusLabels.in_progress, icon: 'i-lucide-circle-dot' },
  in_review: { label: taskStatusLabels.in_review, icon: 'i-lucide-circle-arrow-right' },
  done: { label: taskStatusLabels.done, icon: 'i-lucide-circle-check' },
  canceled: { label: taskStatusLabels.canceled, icon: 'i-lucide-circle-x' }
}

export const priorityMeta: Record<TaskPriority, { label: string, icon: string }> = {
  none: { label: taskPriorityLabels.none, icon: 'i-lucide-minus' },
  low: { label: taskPriorityLabels.low, icon: 'i-lucide-signal-low' },
  medium: { label: taskPriorityLabels.medium, icon: 'i-lucide-signal-medium' },
  high: { label: taskPriorityLabels.high, icon: 'i-lucide-signal-high' },
  urgent: { label: taskPriorityLabels.urgent, icon: 'i-lucide-circle-alert' }
}

const finished: TaskStatus[] = ['done', 'canceled']

export function openBlockers(task: { blockedBy: { status: TaskStatus }[] }) {
  return task.blockedBy.filter(blocker => !finished.includes(blocker.status))
}
