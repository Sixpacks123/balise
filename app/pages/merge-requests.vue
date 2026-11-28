<script setup lang="ts">
const { t } = useI18n()
const { linked, mergeRequests, status } = useMyMergeRequests()

useSeoMeta({ title: () => t('mergeRequests.title') })

type View = 'review' | 'assigned' | 'authored'
const view = ref<View>('review')
const oldestFirst = ref(false)
const sorted = (items: MyMergeRequest[]) => oldestFirst.value
  ? [...items].sort((a, b) => new Date(a.openedAt ?? a.updatedAt).getTime() - new Date(b.openedAt ?? b.updatedAt).getTime())
  : items
const lists = computed<Record<View, MyMergeRequest[]>>(() => ({
  review: sorted(mergeRequests.value.filter(m => m.reviewing)),
  assigned: sorted(mergeRequests.value.filter(m => m.assigned)),
  authored: sorted(mergeRequests.value.filter(m => m.authored))
}))
const viewItems = computed(() => ([
  { value: 'review', icon: 'i-lucide-eye' },
  { value: 'assigned', icon: 'i-lucide-user-check' },
  { value: 'authored', icon: 'i-lucide-pen-line' }
] as const).map(item => ({ ...item, label: t(`mergeRequests.tabs.${item.value}`), badge: String(lists.value[item.value].length) })))
</script>

<template>
  <UDashboardPanel id="merge-requests">
    <template #header>
      <UDashboardNavbar :title="t('mergeRequests.title')">
        <template #leading>
          <UDashboardSidebarCollapse />
          <PageIcon icon="i-lucide-git-pull-request" color="pop" />
        </template>
        <template #right>
          <NotificationsButton />
        </template>
      </UDashboardNavbar>

      <UDashboardToolbar v-if="linked">
        <template #left>
          <UTabs
            v-model="view"
            :items="viewItems"
            :content="false"
            size="xs"
          />
        </template>
        <template #right>
          <USwitch v-model="oldestFirst" :label="t('mergeRequests.oldestFirst')" />
        </template>
      </UDashboardToolbar>
    </template>

    <template #body>
      <UEmpty
        v-if="!linked"
        icon="i-simple-icons-gitlab"
        :title="t('mergeRequests.notLinked.title')"
        :description="t('mergeRequests.notLinked.description')"
        :actions="[{ label: t('mergeRequests.notLinked.action'), icon: 'i-lucide-user', to: '/settings/profile', color: 'neutral', variant: 'outline' }]"
      />
      <UEmpty
        v-else-if="!lists[view].length"
        :icon="status === 'pending' ? 'i-lucide-loader' : 'i-lucide-git-pull-request'"
        :title="t(`mergeRequests.empty.${view}`)"
        :description="t('mergeRequests.empty.description')"
      />
      <div v-else class="max-w-4xl space-y-2">
        <GitlabMergeRequest v-for="item in lists[view]" :key="item.id" :merge-request="item">
          <p class="flex flex-wrap items-center gap-x-3 gap-y-1 ps-6 text-sm text-muted">
            <ULink :to="`/projects/${item.projectKey}`" class="flex items-center gap-1.5">
              <UIcon name="i-lucide-folder" class="size-4" />
              {{ item.projectName }}
            </ULink>
            <ULink v-if="item.task" :to="taskPath(item.task.ref)" class="flex min-w-0 items-center gap-1.5">
              <UIcon name="i-lucide-square-check" class="size-4 shrink-0" />
              <span class="shrink-0">{{ item.task.ref }}</span>
              <span class="truncate text-highlighted">{{ item.task.title }}</span>
            </ULink>
          </p>
        </GitlabMergeRequest>
      </div>
    </template>
  </UDashboardPanel>
</template>
