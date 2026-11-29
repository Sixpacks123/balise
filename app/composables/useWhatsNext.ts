import type { InternalApi } from 'nitropack/types'

export type WhatsNext = InternalApi['/api/me/whats-next']['get']

const sections = ['blocking', 'pipelines', 'toReview', 'mergeRequests', 'tasks', 'todos'] as const

/** What waits on the user across their workspaces, by section, most urgent first. */
export function useWhatsNext() {
  const { user } = useUserSession()
  const { data: next, refresh, status } = useFetch('/api/me/whats-next', { key: 'whats-next' })

  useActivityEvents((event) => {
    if (event.entityType === 'task' || event.entityType === 'gitlab' || (event.entityType === 'todo' && event.entityId === user.value?.id)) refresh()
  })

  const count = computed(() => sections.reduce((sum, section) => sum + (next.value?.[section].length ?? 0), 0))

  async function start(task: { workspaceId: string, id: string }) {
    await $fetch(`/api/workspaces/${task.workspaceId}/tasks/${task.id}`, { method: 'PATCH', body: { status: 'in_progress' } })
    await refresh()
  }

  return { next, count, status, start }
}
