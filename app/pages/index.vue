<script setup lang="ts">
const { current, select } = useWorkspaces()
const { canSeeActivity, canManage } = usePermissions()
const { overview } = useOverview()
const { t } = useI18n()
const createOpen = ref(false)

async function open(workspaceId: string, path: string) {
  select(workspaceId)
  await navigateTo(path)
}
</script>

<template>
  <UDashboardPanel id="home">
    <template #header>
      <UDashboardNavbar :title="t('home.title')">
        <template #leading>
          <UDashboardSidebarCollapse />
          <PageIcon icon="i-lucide-house" color="primary" />
        </template>
        <template v-if="current" #right>
          <NotificationsButton />
        </template>
      </UDashboardNavbar>
    </template>

    <template #body>
      <UEmpty
        v-if="!current"
        icon="i-lucide-briefcase"
        :title="t('home.noWorkspace.title')"
        :description="t('home.noWorkspace.description')"
        :actions="[{ label: t('home.noWorkspace.action'), icon: 'i-lucide-plus', onClick: () => { createOpen = true } }]"
      />
      <div v-else-if="overview" class="space-y-4 sm:space-y-6">
        <HomeSummary :overview="overview" />
        <HomeOnboarding v-if="canManage" :key="current.id" />

        <div class="grid gap-4 sm:gap-6 lg:grid-cols-3">
          <HomeCompletedChart :weeks="overview.completedPerWeek" class="lg:col-span-2" />
          <HomeStatusChart :by-status="overview.byStatus" />
        </div>

        <div class="grid items-start gap-4 sm:gap-6 lg:grid-cols-3">
          <HomeTaskList :tasks="overview.openTasks" class="lg:col-span-2" @open="open" />
          <div class="space-y-4 sm:space-y-6">
            <HomeApprovals v-if="overview.approvals.length" :approvals="overview.approvals" @open="open" />
            <HomeWorkloadChart :workload="overview.workload" />
            <HomeProjects :projects="overview.byProject" @open="open" />
          </div>
        </div>

        <ActivityFeed v-if="canSeeActivity" :workspace-id="current.id" />
      </div>
      <WorkspacesCreateModal v-model:open="createOpen" />
    </template>
  </UDashboardPanel>
</template>
