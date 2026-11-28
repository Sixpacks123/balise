import type { InternalApi } from 'nitropack/types'

export type NotificationItem = InternalApi['/api/workspaces/:workspaceId/notifications']['get'][number]

export function useNotifications() {
  const { workspaceId, base } = useWorkspaceApi()
  const { user } = useUserSession()
  const { data: notifications, refresh } = useFetch(() => `${base.value}/notifications`, {
    key: computed(() => `notifications-${workspaceId.value}`),
    default: () => [],
    immediate: !!workspaceId.value,
    watch: [workspaceId]
  })
  const unread = computed(() => notifications.value.filter(notification => !notification.readAt).length)

  useActivityEvents((event) => {
    if (event.entityType === 'notification' && event.entityId === user.value?.id) refresh()
  })

  async function markRead() {
    await $fetch(`${base.value}/notifications/read`, { method: 'POST' })
    await refresh()
  }

  return { notifications, unread, markRead }
}

export function useTaskReminders(taskId: MaybeRefOrGetter<string | undefined>) {
  const { base } = useWorkspaceApi()
  const url = computed((): `/api/workspaces/${string}/tasks/${string}/reminders` => `${base.value}/tasks/${toValue(taskId)}/reminders`)
  const { data: reminders, refresh } = useFetch(url, {
    default: () => [],
    immediate: !!toValue(taskId),
    watch: false
  })
  watch(() => toValue(taskId), id => id && refresh())

  async function add(remindAt: Date) {
    await $fetch(url.value, { method: 'POST', body: { remindAt: remindAt.toISOString() } })
    await refresh()
  }

  async function remove(id: string) {
    await $fetch(`${url.value}/${id}`, { method: 'DELETE' })
    await refresh()
  }

  return { reminders, add, remove }
}
