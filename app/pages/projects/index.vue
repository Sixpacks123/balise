<script setup lang="ts">
import { h, resolveComponent } from 'vue'
import type { TableColumn } from '@nuxt/ui'
import { projectKinds } from '#shared/schemas/projects'

type ProjectRow = ProjectItem & Omit<ProjectSummary, 'projectId'> & { leadName: string | null }

const { t, d, n, locale } = useI18n()
const { projects } = useProjects()
const { summaries } = useProjectSummaries()
const { members } = useMembers()
const createOpen = ref(false)
const { canManage } = usePermissions()
const { docsAction } = useDocs()
const example = useExampleProject()
const { run, busy } = useToastAction()

async function createExample() {
  const project = await example.create(locale.value === 'fr' ? 'fr' : 'en')
  await navigateTo(`/projects/${project.key}`)
}

const emptyActions = computed(() => [
  ...(canManage.value
    ? [
        { label: t('projects.new'), icon: 'i-lucide-plus', onClick: () => { createOpen.value = true } },
        { label: t('onboarding.example.create'), icon: 'i-lucide-sparkles', color: 'neutral' as const, variant: 'outline' as const, loading: busy.value, onClick: () => run(createExample) }
      ]
    : []),
  docsAction('/utilisation/projets-et-taches')
])

const UBadge = resolveComponent('UBadge')
const PlanningProgress = resolveComponent('PlanningProgress')
const TasksAssignee = resolveComponent('TasksAssignee')
const TasksDueDate = resolveComponent('TasksDueDate')

const state = ref<'active' | 'archived' | 'all'>('active')
const kind = ref<'all' | typeof projectKinds[number]>('all')
const stateItems = computed(() => (['active', 'archived', 'all'] as const).map(value => ({ label: t(`projects.filters.${value}`), value })))
const kindItems = computed(() => [{ label: t('projects.filters.allKinds'), value: 'all' as const }, ...projectKinds.map(value => ({ label: t(`projects.kinds.${value}`), value }))])

const rows = computed<ProjectRow[]>(() => {
  const summaryOf = new Map(summaries.value.map(summary => [summary.projectId, summary]))
  return projects.value
    .filter(project => state.value === 'all' || (state.value === 'archived') === !!project.archivedAt)
    .filter(project => kind.value === 'all' || project.kind === kind.value)
    .map(project => ({
      ...project,
      progress: { total: 0, done: 0 },
      overdue: 0,
      health: null,
      nextDue: null,
      lastActivityAt: project.createdAt,
      ...summaryOf.get(project.id),
      leadName: members.value.find(member => member.userId === project.leadId)?.name ?? null
    }))
})

const healthRank: ProjectSummary['health'][] = [null, 'on_track', 'needs_attention', 'at_risk']
const percent = (row: ProjectRow) => row.progress.total ? row.progress.done / row.progress.total : -1
const TableSortHeader = resolveComponent('TableSortHeader')
const sortable = (label: string): TableColumn<ProjectRow>['header'] => ({ column }) => h(TableSortHeader, { column, label })
const sorting = ref([{ id: 'name', desc: false }])

const columns = computed<TableColumn<ProjectRow>[]>(() => [
  {
    accessorKey: 'key',
    header: sortable(t('projects.key')),
    cell: ({ row }) => h(UBadge, { label: row.original.key, icon: 'i-lucide-folder-kanban', color: avatarColor(row.original.key), variant: 'soft', class: 'rounded-full font-mono' })
  },
  {
    accessorKey: 'name',
    header: sortable(t('common.name')),
    cell: ({ row }) => h('div', { class: 'flex items-center gap-2' }, [
      h('span', { class: 'text-highlighted font-medium' }, row.original.name),
      row.original.isExample && h(UBadge, { label: t('onboarding.example.badge'), icon: 'i-lucide-sparkles', color: 'secondary', variant: 'soft', size: 'sm', class: 'rounded-full' }),
      row.original.archivedAt && h(UBadge, { label: t('projects.archived'), icon: 'i-lucide-archive', color: 'neutral', variant: 'outline', size: 'sm', class: 'rounded-full' })
    ])
  },
  {
    id: 'health',
    accessorFn: row => healthRank.indexOf(row.health),
    header: sortable(t('projects.columns.health')),
    cell: ({ row }) => {
      const health = row.original.health
      return health && h(UBadge, { label: t(`planning.health.${health}`), icon: healthMeta[health].icon, color: healthMeta[health].color, variant: 'soft', class: 'rounded-full' })
    }
  },
  {
    id: 'progress',
    accessorFn: percent,
    header: sortable(t('projects.columns.progress')),
    cell: ({ row }) => h(PlanningProgress, { progress: row.original.progress })
  },
  {
    id: 'nextDue',
    accessorFn: row => row.nextDue?.date,
    header: sortable(t('projects.columns.nextDue')),
    sortUndefined: 'last',
    cell: ({ row }) => {
      const next = row.original.nextDue
      return next && h('div', { class: 'flex items-center gap-2 min-w-0' }, [
        h(TasksDueDate, { date: next.date }),
        h(UBadge, { label: next.name, icon: roadmapKindMeta[next.kind].icon, color: roadmapKindMeta[next.kind].color, variant: 'subtle', size: 'sm', class: 'rounded-full truncate' })
      ])
    }
  },
  {
    accessorKey: 'overdue',
    header: sortable(t('projects.columns.overdue')),
    cell: ({ row }) => row.original.overdue
      ? h(UBadge, { label: n(row.original.overdue), icon: 'i-lucide-calendar-x', color: 'error', variant: 'soft', class: 'rounded-full' })
      : h('span', { class: 'text-muted' }, '0')
  },
  {
    accessorKey: 'leadName',
    header: sortable(t('projects.columns.lead')),
    sortUndefined: 'last',
    cell: ({ row }) => row.original.leadName && h(TasksAssignee, { name: row.original.leadName })
  },
  {
    accessorKey: 'lastActivityAt',
    header: sortable(t('projects.columns.lastActivity')),
    cell: ({ row }) => h('span', { class: 'text-muted' }, d(new Date(row.original.lastActivityAt), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }))
  }
])
</script>

<template>
  <UDashboardPanel id="projects">
    <template #header>
      <UDashboardNavbar :title="t('nav.projects')">
        <template #leading>
          <UDashboardSidebarCollapse />
          <PageIcon icon="i-lucide-folder-kanban" color="warning" />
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
      <UDashboardToolbar v-if="projects.length">
        <template #left>
          <USelect v-model="state" :items="stateItems" class="w-36" />
          <USelect v-model="kind" :items="kindItems" class="w-40" />
        </template>
      </UDashboardToolbar>
    </template>

    <template #body>
      <UEmpty
        v-if="!projects.length"
        icon="i-lucide-folder-kanban"
        :title="t('projects.empty')"
        :description="canManage ? t('projects.emptyCreate') : t('projects.emptyAsk')"
        :actions="emptyActions"
      />
      <UTable
        v-else
        v-model:sorting="sorting"
        :data="rows"
        :columns="columns"
        :empty="t('projects.filters.empty')"
        class="cursor-pointer"
        @select="(_, row) => navigateTo(`/projects/${row.original.key}`)"
      />
      <ProjectsCreateModal v-model:open="createOpen" />
    </template>
  </UDashboardPanel>
</template>
