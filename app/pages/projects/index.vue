<script setup lang="ts">
import { h, resolveComponent } from 'vue'
import type { TableColumn } from '@nuxt/ui'

const { t } = useI18n()
const { projects } = useProjects()
const createOpen = ref(false)
const { canManage } = usePermissions()

const UBadge = resolveComponent('UBadge')

const columns = computed<TableColumn<ProjectItem>[]>(() => [
  {
    accessorKey: 'key',
    header: t('projects.key'),
    cell: ({ row }) => h(UBadge, { label: row.original.key, icon: 'i-lucide-folder-kanban', color: avatarColor(row.original.key), variant: 'soft', class: 'rounded-full font-mono' })
  },
  { accessorKey: 'name', header: t('common.name'), cell: ({ row }) => h('span', { class: 'text-highlighted font-medium' }, row.original.name) },
  { accessorKey: 'description', header: t('projects.description') },
  {
    id: 'state',
    header: t('projects.state'),
    cell: ({ row }) => row.original.archivedAt
      ? h(UBadge, { label: t('projects.archived'), icon: 'i-lucide-archive', color: 'neutral', variant: 'outline', class: 'rounded-full' })
      : h(UBadge, { label: t('projects.active'), icon: 'i-lucide-zap', color: 'success', variant: 'soft', class: 'rounded-full' })
  }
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
        :ui="{ tbody: '[&>tr]:transition-colors [&>tr]:hover:bg-elevated/50' }"
        @select="(_, row) => navigateTo(`/projects/${row.original.key}`)"
      />
      <ProjectsCreateModal v-model:open="createOpen" />
    </template>
  </UDashboardPanel>
</template>
