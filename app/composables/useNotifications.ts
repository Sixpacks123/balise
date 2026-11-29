import type { InternalApi } from 'nitropack/types'
import { notificationFilters, type NotificationFilter, type NotificationSettingsInput } from '#shared/schemas/notifications'

export type NotificationItem = InternalApi['/api/workspaces/:workspaceId/notifications']['get'][number]

export function useNotifications(filter: MaybeRefOrGetter<NotificationFilter> = 'all') {
  const { workspaceId, base } = useWorkspaceApi()
  const { user } = useUserSession()
  const key = (value: NotificationFilter) => `notifications-${workspaceId.value}-${value}`
  const { data: notifications, refresh } = useWorkspaceFetch(() => `${base.value}/notifications`, {
    query: computed(() => ({ filter: toValue(filter) })),
    key: computed(() => key(toValue(filter)))
  })
  const unread = computed(() => notifications.value.filter(notification => !notification.readAt).length)

  useActivityEvents((event) => {
    if (event.entityType === 'notification' && event.entityId === user.value?.id) refresh()
  })

  /** Marks the given notifications read, or all of them, and refreshes every list of the inbox. */
  async function markRead(ids?: string[]) {
    await $fetch(`${base.value}/notifications/read`, { method: 'POST', body: ids ? { ids } : {} })
    await refreshNuxtData(notificationFilters.map(key))
  }

  return { notifications, unread, markRead }
}

export function useTaskFollow(taskId: MaybeRefOrGetter<string | undefined>) {
  const { base } = useWorkspaceApi()
  const { user } = useUserSession()
  const url = computed((): `/api/workspaces/${string}/tasks/${string}/follow` => `${base.value}/tasks/${toValue(taskId)}/follow`)
  const { data, refresh } = useFetch(url, {
    default: () => ({ following: false }),
    immediate: !!toValue(taskId),
    watch: false
  })
  watch(() => toValue(taskId), id => id && refresh())

  // Being assigned or mentioned makes a member follow the task, and notifies them.
  useActivityEvents((event) => {
    if (toValue(taskId) && (event.entityId === toValue(taskId) || (event.entityType === 'notification' && event.entityId === user.value?.id))) refresh()
  })

  async function setFollowing(following: boolean) {
    data.value = await $fetch(url.value, { method: 'PUT', body: { following } })
  }

  return { following: computed(() => data.value.following), setFollowing }
}

export function useNotificationSettings() {
  const { data: settings, refresh } = useFetch('/api/me/notification-settings', { key: 'my-notification-settings' })

  async function save(input: NotificationSettingsInput) {
    settings.value = await $fetch('/api/me/notification-settings', { method: 'PUT', body: input })
  }

  return { settings, refresh, save }
}

/** Stops the notification emails from the link of an email, with or without a session. */
export function useEmailUnsubscribe() {
  async function unsubscribe(user: string, token: string) {
    await $fetch('/api/notifications/unsubscribe', { method: 'POST', body: { user, token } })
  }

  return { unsubscribe }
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
