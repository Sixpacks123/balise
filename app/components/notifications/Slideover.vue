<script setup lang="ts">
const { isNotificationsSlideoverOpen } = useDashboard()
const { notifications, unread, markRead } = useNotifications()
const { t } = useI18n()

watch(isNotificationsSlideoverOpen, (open) => {
  if (!open && unread.value) {
    markRead()
  }
})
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
      <NotificationsItem
        v-for="notification in notifications"
        :key="notification.id"
        :notification="notification"
        class="-mx-3 first:-mt-3 last:-mb-3"
        @click="isNotificationsSlideoverOpen = false"
      />
    </template>
    <template #footer>
      <UButton
        :label="t('notifications.seeAll')"
        icon="i-lucide-inbox"
        to="/inbox"
        color="neutral"
        variant="outline"
        block
        @click="isNotificationsSlideoverOpen = false"
      />
    </template>
  </USlideover>
</template>
