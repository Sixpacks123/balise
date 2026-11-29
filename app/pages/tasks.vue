<script setup lang="ts">
const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const { canEdit } = usePermissions()
const { requests: pendingRequests } = useIntake()

const tabs = ['tasks', 'todos', 'requests'] as const
type Tab = typeof tabs[number]

const tab = computed<Tab>({
  get: () => tabs.find(value => value === route.query.tab) ?? 'tasks',
  set: value => router.replace({ query: { ...route.query, tab: value === 'tasks' ? undefined : value } })
})

const tabItems = computed(() => [
  { label: t('myTasks.tabs.tasks'), icon: 'i-lucide-folder-kanban', value: 'tasks' },
  { label: t('myTasks.tabs.todos'), icon: 'i-lucide-list-todo', value: 'todos' },
  {
    label: t('myTasks.tabs.requests'),
    icon: 'i-lucide-inbox',
    value: 'requests',
    badge: canEdit.value && pendingRequests.value.length ? { label: String(pendingRequests.value.length), color: 'pop' as const, variant: 'solid' as const, class: 'rounded-full' } : undefined
  }
])

// Older links open the task through ?task=REF.
if (typeof route.query.task === 'string') {
  await navigateTo(taskPath(route.query.task), { replace: true })
}
</script>

<template>
  <UDashboardPanel id="tasks">
    <template #header>
      <UDashboardNavbar :title="t('myTasks.title')" :ui="{ title: 'font-display text-xl' }">
        <template #leading>
          <UDashboardSidebarCollapse />
          <PageIcon icon="i-lucide-list-checks" color="info" />
        </template>
        <template #right>
          <NotificationsButton />
        </template>
      </UDashboardNavbar>

      <UDashboardToolbar>
        <template #left>
          <UTabs
            v-model="tab"
            :items="tabItems"
            :content="false"
            size="sm"
            color="secondary"
            :ui="{ trigger: 'font-display' }"
          />
        </template>
        <template #right>
          <p class="hidden text-sm text-muted md:block">
            {{ t(`myTasks.hints.${tab}`) }}
          </p>
        </template>
      </UDashboardToolbar>
    </template>

    <template #body>
      <FocusBanner v-if="tab === 'tasks'" class="mb-4" />
      <TasksWorkspaceList v-if="tab === 'tasks'" />
      <TodosList v-else-if="tab === 'todos'" />
      <IntakeList v-else />
    </template>
  </UDashboardPanel>
</template>
