import type { TaskFilter } from '#shared/schemas/planning'
import type { TaskPriority, TaskStatus } from '#shared/schemas/tasks'

type BadgeColor = 'primary' | 'secondary' | 'success' | 'info' | 'warning' | 'error' | 'neutral'

export interface Meta {
  label: string
  icon: string
  color: BadgeColor
  /** Text color class for a bare icon. */
  iconClass: string
}

// The label getter reads the current locale, so labels follow a language change.
function meta(key: string, icon: string, color: BadgeColor, iconClass: string): Meta {
  return { icon, color, iconClass, get label() {
    return useNuxtApp().$i18n.t(key)
  } }
}

export const statusMeta: Record<TaskStatus, Meta> = {
  backlog: meta('tasks.status.backlog', 'i-lucide-circle-dashed', 'neutral', 'text-dimmed'),
  todo: meta('tasks.status.todo', 'i-lucide-circle', 'info', 'text-info'),
  in_progress: meta('tasks.status.in_progress', 'i-lucide-circle-dot', 'warning', 'text-warning'),
  in_review: meta('tasks.status.in_review', 'i-lucide-circle-arrow-right', 'secondary', 'text-secondary'),
  done: meta('tasks.status.done', 'i-lucide-circle-check', 'success', 'text-success'),
  canceled: meta('tasks.status.canceled', 'i-lucide-circle-x', 'neutral', 'text-muted')
}

export const priorityMeta: Record<TaskPriority, Meta> = {
  none: meta('tasks.priority.none', 'i-lucide-minus', 'neutral', 'text-dimmed'),
  low: meta('tasks.priority.low', 'i-lucide-signal-low', 'info', 'text-info'),
  medium: meta('tasks.priority.medium', 'i-lucide-signal-medium', 'secondary', 'text-secondary'),
  high: meta('tasks.priority.high', 'i-lucide-signal-high', 'warning', 'text-warning'),
  urgent: meta('tasks.priority.urgent', 'i-lucide-flame', 'error', 'text-error')
}

/** A select or menu item with the colored icon of a status or priority. */
export function metaItem(meta: Meta) {
  return { label: meta.label, icon: meta.icon, ui: { itemLeadingIcon: meta.iconClass } }
}

const avatarColors: BadgeColor[] = ['primary', 'secondary', 'info', 'warning']

/** A stable color per person, so the same member always has the same avatar. */
export function avatarColor(name: string): BadgeColor {
  let hash = 0
  for (const char of name) {
    hash = (hash * 31 + char.charCodeAt(0)) | 0
  }
  return avatarColors[Math.abs(hash) % avatarColors.length]!
}

/** Color of a due date: past is late, today and tomorrow are close. */
export function dueColor(dueDate: string, done = false): BadgeColor {
  if (done) {
    return 'neutral'
  }
  const today = localDay()
  const soon = localDay(1)
  return dueDate < today ? 'error' : dueDate <= soon ? 'warning' : 'neutral'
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
    && (!filter.awaitingApproval || task.approval === 'pending')
  )
}

/** A custom field value as text, for read-only display. */
export function fieldText(field: { type: string, options: { id: string, label: string }[] }, value: unknown, members: { userId: string, name: string }[]) {
  if (value === undefined || value === null || value === '') {
    return ''
  }
  const label = (id: unknown) => field.options.find(option => option.id === id)?.label ?? ''
  switch (field.type) {
    case 'select': return label(value)
    case 'multi_select': return (value as string[]).map(label).join(', ')
    case 'member': return members.find(member => member.userId === value)?.name ?? ''
    case 'checkbox': return value ? '✓' : ''
    case 'date': return useNuxtApp().$i18n.d(new Date(`${value}T00:00:00`), { day: 'numeric', month: 'short', year: 'numeric' })
    case 'number': return useNuxtApp().$i18n.n(Number(value))
    default: return String(value)
  }
}
