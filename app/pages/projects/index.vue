<script setup lang="ts">
import type { TableColumn } from '@nuxt/ui'

const { t } = useI18n()
const { projects } = useProjects()
const createOpen = ref(false)
const { canManage } = usePermissions()

const columns = computed<TableColumn<ProjectItem>[]>(() => [
  { accessorKey: 'key', header: t('projects.key') },
  { accessorKey: 'name', header: t('common.name') },
  { accessorKey: 'description', header: t('projects.description') },
  { id: 'state', header: t('projects.state'), accessorFn: project => project.archivedAt ? t('projects.archived') : t('projects.active') }
])
</script>

<template>
  <UDashboardPanel id="projects">
    <template #header>
      <UDashboardNavbar :title="t('nav.projects')">
        <template #leading>
          <UDashboardSidebarCollapse />
        </template>
        <template #right>
          <NotificationsButton />
          <UButton
            v-if="canManage"
            :label="t('projects.new')"
            icon="i-lucide-plus"
            @click="createOpen = true"
          />
        </template>
      </UDashboardNavbar>
    </template>

    <template #body>
      <UEmpty
        v-if="!projects.length"
        icon="i-lucide-folder-kanban"
        :title="t('projects.empty')"
        :description="canManage ? t('projects.emptyCreate') : t('projects.emptyAsk')"
      />
      <UTable
        v-else
        :data="projects"
        :columns="columns"
        class="cursor-pointer"
        @select="(_, row) => navigateTo(`/projects/${row.original.key}`)"
      />
      <ProjectsCreateModal v-model:open="createOpen" />
    </template>
  </UDashboardPanel>
</template>
