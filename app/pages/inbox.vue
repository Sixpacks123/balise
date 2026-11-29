<script setup lang="ts">
import { notificationFilters, type NotificationFilter } from '#shared/schemas/notifications'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const { run, busy } = useToastAction()

useSeoMeta({ title: () => t('inbox.title') })

const filter = computed<NotificationFilter>({
  get: () => notificationFilters.find(value => value === route.query.filter) ?? 'unread',
  set: value => router.replace({ query: { ...route.query, filter: value === 'unread' ? undefined : value } })
})

const filterItems = computed(() => notificationFilters.map(value => ({ label: t(`inbox.filters.${value}`), value })))

const { notifications, markRead } = useNotifications(filter)
const { unread } = useNotifications()

// One group per task, merge request or intake request, the most recent first.
const groups = computed(() => {
  const byTarget = new Map<string, NotificationItem[]>()
  for (const notification of notifications.value) {
    const target = notificationTarget(notification)
    byTarget.set(target, [...byTarget.get(target) ?? [], notification])
  }
  return [...byTarget.entries()].map(([target, items]) => ({ target, heading: notificationHeading(items[0]!), items }))
})

function open(notification: NotificationItem) {
  if (!notification.readAt) {
    run(() => markRead([notification.id]))
  }
}
</script>

<template>
  <UDashboardPanel id="inbox">
    <template #header>
      <UDashboardNavbar :title="t('inbox.title')" :ui="{ title: 'font-display text-xl' }">
        <template #leading>
          <UDashboardSidebarCollapse />
          <PageIcon icon="i-lucide-inbox" color="primary" />
        </template>
        <template #right>
          <UButton
            :label="t('inbox.markAllRead')"
            icon="i-lucide-check-check"
            color="neutral"
            variant="outline"
            :loading="busy"
            :disabled="!unread"
            @click="run(() => markRead())"
          />
        </template>
      </UDashboardNavbar>

      <UDashboardToolbar>
        <template #left>
          <UTabs
            v-model="filter"
            :items="filterItems"
            :content="false"
            size="sm"
            color="secondary"
            :ui="{ trigger: 'font-display' }"
          />
        </template>
      </UDashboardToolbar>
    </template>

    <template #body>
      <UEmpty
        v-if="!groups.length"
        icon="i-lucide-inbox"
        :title="t(`inbox.empty.${filter}`)"
        :description="t('inbox.emptyDescription')"
      />
      <div v-else class="w-full lg:max-w-3xl mx-auto space-y-4">
        <UPageCard
          v-for="group in groups"
          :key="group.target"
          variant="subtle"
          :ui="{ container: 'gap-y-1 sm:p-4' }"
        >
          <ULink :to="group.target" :target="group.target.startsWith('http') ? '_blank' : undefined" class="font-medium text-highlighted truncate">
            {{ group.heading }}
          </ULink>
          <NotificationsItem
            v-for="notification in group.items"
            :key="notification.id"
            :notification="notification"
            :heading="false"
            class="-mx-3"
            @click="open(notification)"
          />
        </UPageCard>
      </div>
    </template>
  </UDashboardPanel>
</template>
