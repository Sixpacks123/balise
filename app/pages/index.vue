<script setup lang="ts">
const { current } = useWorkspaces()
const createOpen = ref(false)
</script>

<template>
  <UDashboardPanel id="home">
    <template #header>
      <UDashboardNavbar :title="current?.name ?? 'Home'">
        <template #leading>
          <UDashboardSidebarCollapse />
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
        title="No workspace yet"
        description="Create a workspace to start working with your team."
        :actions="[{ label: 'New workspace', icon: 'i-lucide-plus', onClick: () => { createOpen = true } }]"
      />
      <ActivityFeed v-else :workspace-id="current.id" class="w-full lg:max-w-2xl mx-auto" />
      <WorkspacesCreateModal v-model:open="createOpen" />
    </template>
  </UDashboardPanel>
</template>
