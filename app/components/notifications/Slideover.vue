<script setup lang="ts">
const { isNotificationsSlideoverOpen } = useDashboard()
const { notifications, unread, markRead } = useNotifications()
const { t, d, locale } = useI18n()

watch(isNotificationsSlideoverOpen, (open) => {
  if (!open && unread.value) {
    markRead()
  }
})

const icons: Record<NotificationItem['kind'], string> = {
  due: 'i-lucide-calendar-clock',
  reminder: 'i-lucide-alarm-clock',
  review_requested: 'i-lucide-git-pull-request',
  pipeline_failed: 'i-lucide-circle-x',
  agent_submitted: 'i-lucide-bot',
  meeting_invited: 'i-lucide-users-round',
  meeting_soon: 'i-lucide-alarm-clock',
  approval_requested: 'i-lucide-stamp',
  approval_decided: 'i-lucide-badge-check',
  webhook_disabled: 'i-lucide-webhook-off'
}

function describe(notification: NotificationItem) {
  if (notification.kind === 'due') return t('notifications.due', { date: notification.dueDate })
  if (notification.meeting) return t(`notifications.${notification.kind}`, { date: d(new Date(notification.meeting.startsAt), { dateStyle: 'medium', timeStyle: 'short' }) })
  return t(`notifications.${notification.kind}`)
}

function heading(notification: NotificationItem) {
  if (notification.webhook) return notification.webhook
  if (notification.mergeRequest) return `${notification.mergeRequest.projectKey} !${notification.mergeRequest.iid} ${notification.mergeRequest.title}`
  if (notification.meeting) return `${notification.meeting.projectKey} · ${notification.meeting.title}`
  return `${notification.ref} ${notification.title}`
}

function target(notification: NotificationItem) {
  if (notification.webhook) return '/settings/webhooks'
  if (notification.mergeRequest) return notification.mergeRequest.url
  if (notification.meeting) return `/projects/${notification.meeting.projectKey}/meetings?meeting=${notification.meeting.id}`
  return taskPath(notification.ref!)
}
</script>

<template>
  <USlideover v-model:open="isNotificationsSlideoverOpen" :title="t('notifications.title')">
    <template #body>
      <UEmpty
        v-if="!notifications.length"
        icon="i-lucide-bell-off"
        :title="t('notifications.empty')"
        :description="t('notifications.emptyDescription')"
      />
      <NuxtLink
        v-for="notification in notifications"
        :key="notification.id"
        :to="target(notification)"
        :target="notification.mergeRequest ? '_blank' : undefined"
        class="px-3 py-2.5 rounded-md hover:bg-elevated/50 flex items-center gap-3 relative -mx-3 first:-mt-3 last:-mb-3"
        @click="isNotificationsSlideoverOpen = false"
      >
        <UChip color="error" :show="!notification.readAt" inset>
          <UIcon :name="icons[notification.kind]" class="size-5 text-muted" />
        </UChip>

        <div class="text-sm flex-1 min-w-0">
          <p class="flex items-center justify-between gap-2">
            <span class="text-highlighted font-medium truncate">{{ heading(notification) }}</span>
            <time :datetime="notification.createdAt" class="text-muted text-xs shrink-0">{{ new Date(notification.createdAt).toLocaleString(locale) }}</time>
          </p>
          <p class="text-dimmed">
            {{ describe(notification) }}
          </p>
        </div>
      </NuxtLink>
    </template>
  </USlideover>
</template>
