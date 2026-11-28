<script setup lang="ts">
const { isNotificationsSlideoverOpen } = useDashboard()
const { unread } = useNotifications()
</script>

<template>
  <UTooltip text="Notifications" :shortcuts="['N']">
    <UButton
      color="neutral"
      variant="ghost"
      square
      aria-label="Notifications"
      @click="isNotificationsSlideoverOpen = true"
    >
      <UChip color="error" :show="unread > 0" inset>
        <UIcon name="i-lucide-bell" class="size-5 shrink-0" />
      </UChip>
    </UButton>
  </UTooltip>
</template>
