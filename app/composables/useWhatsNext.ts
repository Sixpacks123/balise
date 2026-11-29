import type { InternalApi } from 'nitropack/types'
import type { ActivityEvent } from '#shared/schemas/realtime'

export type WhatsNext = InternalApi['/api/me/whats-next']['get']

const sections = ['blocking', 'pipelines', 'toReview', 'mergeRequests', 'tasks', 'todos'] as const
/** The badge leaves out the merge requests to review, already counted by the Merge requests badge. */
const badgeSections = sections.filter(section => section !== 'toReview')

const timeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone

/** Events that can change what waits on the user: tasks, GitLab sync, and their own to-dos. */
function changesWhatsNext(event: ActivityEvent, userId: string | undefined) {
  return (event.entityType === 'task' && ['created', 'updated', 'deleted'].includes(event.action))
    || event.entityType === 'gitlab'
    || (event.entityType === 'todo' && event.entityId === userId)
}

/** What waits on the user across their workspaces, by section, most urgent first. */
export function useWhatsNext() {
  const { user } = useUserSession()
  const { data: next, refresh, status } = useFetch('/api/me/whats-next', { key: 'whats-next', query: { timeZone: timeZone() } })

  useActivityEvents((event) => {
    if (changesWhatsNext(event, user.value?.id)) refresh()
  })

  const count = computed(() => sections.reduce((sum, section) => sum + (next.value?.[section].length ?? 0), 0))

  async function start(task: { workspaceId: string, id: string }) {
    await $fetch(`/api/workspaces/${task.workspaceId}/tasks/${task.id}`, { method: 'PATCH', body: { status: 'in_progress' } })
    await refresh()
  }

  return { next, count, status, start }
}

/** How many things wait on the user in the current workspace, for the navigation badge. */
export function useWhatsNextCount() {
  const { workspaceId, base } = useWorkspaceApi()
  const { user } = useUserSession()
  const { data, refresh } = useFetch(() => `${base.value}/whats-next`, {
    key: computed(() => `whats-next-${workspaceId.value}`),
    query: { timeZone: timeZone() },
    immediate: !!workspaceId.value,
    watch: [workspaceId]
  })

  useActivityEvents((event) => {
    if (changesWhatsNext(event, user.value?.id)) refresh()
  })

  return computed(() => badgeSections.reduce((sum, section) => sum + (data.value?.[section].length ?? 0), 0))
}
