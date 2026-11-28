<script setup lang="ts">
import type { TableColumn } from '@nuxt/ui'

const { current } = useWorkspaces()
const { projects } = useProjects()
const createOpen = ref(false)
const canManage = computed(() => current.value?.role === 'owner' || current.value?.role === 'admin')

const columns: TableColumn<ProjectItem>[] = [
  { accessorKey: 'key', header: 'Key' },
  { accessorKey: 'name', header: 'Name' },
  { accessorKey: 'description', header: 'Description' },
  { id: 'state', header: 'State', accessorFn: project => project.archivedAt ? 'Archived' : 'Active' }
]
</script>

<template>
  <UDashboardPanel id="projects">
    <template #header>
      <UDashboardNavbar title="Projects">
        <template #leading>
          <UDashboardSidebarCollapse />
        </template>
        <template #right>
          <NotificationsButton />
          <UButton
            v-if="canManage"
            label="New project"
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
        title="No project yet"
        :description="canManage ? 'Create a project to start adding tasks.' : 'An admin can create the first project.'"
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
