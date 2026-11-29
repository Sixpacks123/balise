<script setup lang="ts">
const props = withDefaults(defineProps<{ notification: NotificationItem, heading?: boolean }>(), { heading: true })
const { t, locale } = useI18n()

const text = computed(() => {
  const notification = props.notification
  const actor = notification.actorName ?? t('notifications.someone')
  if (notification.kind === 'due') {
    return t('notifications.due', { date: notification.dueDate ? shortDate(notification.dueDate, locale.value) : '' })
  }
  if (notification.kind === 'intake_decided') {
    return t(notification.intake?.status === 'declined' ? 'notifications.intakeDeclined' : 'notifications.intakeAccepted')
  }
  return t(`notifications.${notification.kind}`, { actor })
})
</script>

<template>
  <NuxtLink
    :to="notificationTarget(notification)"
    :target="notification.mergeRequest ? '_blank' : undefined"
    class="px-3 py-2.5 rounded-md hover:bg-elevated/50 flex items-center gap-3"
  >
    <UChip color="error" :show="!notification.readAt" inset>
      <UIcon :name="notificationIcons[notification.kind]" class="size-5 text-muted" />
    </UChip>

    <div class="text-sm flex-1 min-w-0">
      <p class="flex items-center justify-between gap-2">
        <span v-if="heading" class="text-highlighted font-medium truncate">{{ notificationHeading(notification) }}</span>
        <span v-else class="text-default truncate">{{ text }}</span>
        <time :datetime="notification.createdAt" class="text-muted text-xs shrink-0">{{ new Date(notification.createdAt).toLocaleString(locale) }}</time>
      </p>
      <p v-if="heading" class="text-dimmed">
        {{ text }}
      </p>
    </div>
  </NuxtLink>
</template>
