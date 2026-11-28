<script setup lang="ts">
const { isNotificationsSlideoverOpen } = useDashboard()
const { notifications, unread, markRead } = useNotifications()

watch(isNotificationsSlideoverOpen, (open) => {
  if (!open && unread.value) {
    markRead()
  }
})

function describe(notification: NotificationItem) {
  return notification.kind === 'due' ? `Due ${notification.dueDate}` : 'Reminder'
}
</script>

<template>
  <USlideover v-model:open="isNotificationsSlideoverOpen" title="Notifications">
    <template #body>
      <UEmpty
        v-if="!notifications.length"
        icon="i-lucide-bell-off"
        title="No notification"
        description="Reminders and upcoming due dates show up here."
      />
      <NuxtLink
        v-for="notification in notifications"
        :key="notification.id"
        :to="`/projects/${notification.ref.split('-')[0]}?task=${notification.ref}`"
        class="px-3 py-2.5 rounded-md hover:bg-elevated/50 flex items-center gap-3 relative -mx-3 first:-mt-3 last:-mb-3"
        @click="isNotificationsSlideoverOpen = false"
      >
        <UChip color="error" :show="!notification.readAt" inset>
          <UIcon :name="notification.kind === 'due' ? 'i-lucide-calendar-clock' : 'i-lucide-alarm-clock'" class="size-5 text-muted" />
        </UChip>

        <div class="text-sm flex-1 min-w-0">
          <p class="flex items-center justify-between gap-2">
            <span class="text-highlighted font-medium truncate">{{ notification.ref }} {{ notification.title }}</span>
            <time :datetime="notification.createdAt" class="text-muted text-xs shrink-0">{{ new Date(notification.createdAt).toLocaleString() }}</time>
          </p>
          <p class="text-dimmed">
            {{ describe(notification) }}
          </p>
        </div>
      </NuxtLink>
    </template>
  </USlideover>
</template>
