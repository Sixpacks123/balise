<script setup lang="ts">
import type { NavigationMenuItem } from '@nuxt/ui'
import type { TableLayout } from '#shared/schemas/layouts'
import type { ViewDisplay, ViewFilter, ViewSort } from '#shared/schemas/planning'
import { hasModule, type ProjectModule } from '#shared/schemas/projects'
import type { CreateTaskInput } from '#shared/schemas/tasks'
import { taskStatuses } from '#shared/schemas/tasks'

const route = useRoute()
const router = useRouter()
const key = computed(() => String(route.params.key).toUpperCase())

const { t } = useI18n()
const { canEdit, canManage } = usePermissions()
const { projects } = useProjects()
const { members } = useMembers()
const { labels } = useLabels()
const project = computed(() => projects.value.find(p => p.key === key.value))
const { tasks, update, updateMany, removeMany } = useTasks(() => project.value?.id)
const bulk = computed(() => canEdit.value ? { update: updateMany, remove: removeMany } : undefined)
const { milestones, cycles, releases } = usePlanning(() => project.value?.id)
const enabled = (module: ProjectModule) => !project.value || hasModule(project.value, module)
const planning = computed(() => ({
  milestones: milestones.value,
  cycles: enabled('cycles') ? cycles.value : undefined,
  releases: enabled('releases') ? releases.value : undefined
}))

const filter = ref<ViewFilter>({})
const sort = ref<ViewSort | null>(null)
const layout = ref<TableLayout | null>(null)
const { tasksUrl } = useExports()
const hasFilter = computed(() => Object.values(filter.value).some(value => Array.isArray(value) ? value.length : value))

const visibleTasks = computed(() => filterTasks(tasks.value, filter.value))

// The open saved view follows the list, board and calendar tabs.
const viewQuery = computed(() => ({ view: route.query.view }))
const links = computed<NavigationMenuItem[]>(() => [
  { label: t('projects.views.list'), icon: 'i-lucide-list', to: { path: `/projects/${key.value}`, query: viewQuery.value }, exact: true },
  { label: t('projects.views.board'), icon: 'i-lucide-square-kanban', to: { path: `/projects/${key.value}/board`, query: viewQuery.value } },
  { label: t('projects.views.calendar'), icon: 'i-lucide-calendar', to: { path: `/projects/${key.value}/calendar`, query: viewQuery.value } },
  { label: t('projects.views.roadmap'), icon: 'i-lucide-milestone', to: `/projects/${key.value}/roadmap` },
  ...(enabled('cycles') ? [{ label: t('projects.views.cycles'), icon: 'i-lucide-refresh-cw', to: `/projects/${key.value}/cycles` }] : []),
  { label: t('projects.views.epics'), icon: 'i-lucide-layers', to: `/projects/${key.value}/epics` },
  { label: t('projects.views.registers'), icon: 'i-lucide-shield-alert', to: `/projects/${key.value}/registers` },
  ...(enabled('gitlab') ? [{ label: 'GitLab', icon: 'i-lucide-gitlab', to: `/projects/${key.value}/gitlab` }] : []),
  ...(canManage.value ? [{ label: t('projectSettings.tab'), icon: 'i-lucide-settings', to: `/projects/${key.value}/settings` }] : [])
])

const moduleViews: Record<string, ProjectModule> = { cycles: 'cycles', gitlab: 'gitlab' }
const viewOff = computed(() => {
  const module = moduleViews[route.path.split('/')[3] ?? '']
  return module ? !enabled(module) : false
})

const taskViews = ['', '/board', '/calendar']
const showFilters = computed(() => taskViews.some(view => route.path === `/projects/${route.params.key}${view}`))
const showQuickAdd = computed(() => canEdit.value && !project.value?.archivedAt && ['', '/board'].some(view => route.path === `/projects/${route.params.key}${view}`))

const statusItems = computed(() => taskStatuses.map(status => ({ ...metaItem(statusMeta[status]), value: status })))
const memberItems = computed(() => members.value.map(m => ({ label: m.name, avatar: { alt: m.name, color: avatarColor(m.name) }, value: m.userId })))
const labelItems = computed(() => labels.value.map(l => ({ label: l.name, chip: { color: l.color }, value: l.id })))
const milestoneItems = computed(() => planning.value.milestones.map(m => ({ label: m.name, value: m.id })))
const cycleItems = computed(() => (planning.value.cycles ?? []).map(c => ({ label: c.name, value: c.id })))
const releaseItems = computed(() => (planning.value.releases ?? []).map(r => ({ label: r.name, value: r.id })))

const display = computed<ViewDisplay>({
  get: () => route.path.endsWith('/board') ? 'board' : 'list',
  set: value => router.replace({ path: `/projects/${key.value}${value === 'board' ? '/board' : ''}`, query: route.query })
})

function showTasks(change: ViewFilter) {
  filter.value = change
  router.push(`/projects/${key.value}`)
}

const createOpen = ref(false)
const createDefaults = ref<Partial<CreateTaskInput>>()

function createTask(defaults?: Partial<CreateTaskInput>) {
  createDefaults.value = defaults
  createOpen.value = true
}
useShortcuts('shortcuts.groups.project', () => canEdit.value && project.value && !project.value.archivedAt
  ? [{ keys: 'c', label: 'shortcuts.createTask', run: () => createTask() }]
  : [])

function openTask(task: TaskItem) {
  return navigateTo(taskPath(task.ref))
}

const { record } = useFavorites()
watch(() => project.value?.id, (id) => {
  if (id && import.meta.client) record({ kind: 'project', itemId: id }).catch(() => {})
}, { immediate: true })

// Older links open the task through ?task=REF.
if (typeof route.query.task === 'string') {
  await navigateTo(taskPath(route.query.task), { replace: true })
}
</script>

<template>
  <UDashboardPanel :id="`project-${key}`">
    <template #header>
      <UDashboardNavbar :title="project?.name ?? key">
        <template #leading>
          <UDashboardSidebarCollapse />
          <PageIcon icon="i-lucide-folder" color="warning" />
        </template>
        <template #right>
          <FavoritesButton v-if="project" kind="project" :item-id="project.id" />
          <NotificationsButton />
          <UButton
            v-if="canEdit && project && !project.archivedAt"
            :label="t('tasks.new')"
            icon="i-lucide-plus"
            @click="createTask()"
          />
        </template>
      </UDashboardNavbar>

      <UDashboardToolbar>
        <UNavigationMenu :items="links" highlight class="-mx-1 flex-1" />
      </UDashboardToolbar>
    </template>

    <template #body>
      <UEmpty v-if="!project" icon="i-lucide-folder-x" :title="t('projects.notFound')" />
      <UEmpty
        v-else-if="viewOff"
        icon="i-lucide-puzzle"
        :title="t('projects.kinds.viewOff')"
        :description="t('projects.kinds.viewOffDescription')"
      />
      <div v-else-if="showFilters" class="flex flex-wrap items-center justify-between gap-1.5">
        <UInput
          v-model="filter.q"
          icon="i-lucide-search"
          :placeholder="t('filters.search')"
          class="max-w-sm"
        />
        <div class="flex flex-wrap items-center gap-1.5">
          <UButton
            v-if="hasFilter"
            :label="t('filters.clear')"
            icon="i-lucide-x"
            color="neutral"
            variant="ghost"
            @click="filter = {}"
          />
          <USelect
            v-model="filter.status"
            icon="i-lucide-circle-dot"
            :items="statusItems"
            multiple
            :placeholder="t('tasks.fields.status')"
            class="min-w-28"
          />
          <USelect
            v-model="filter.assigneeId"
            icon="i-lucide-user"
            :items="memberItems"
            :placeholder="t('tasks.fields.assignee')"
            class="min-w-28"
          />
          <USelect
            v-model="filter.labelId"
            icon="i-lucide-tag"
            :items="labelItems"
            :placeholder="t('tasks.fields.label')"
            class="min-w-24"
          />
          <USelect
            v-if="milestoneItems.length"
            v-model="filter.milestoneId"
            icon="i-lucide-milestone"
            :items="milestoneItems"
            :placeholder="t('tasks.fields.milestone')"
            class="min-w-28"
          />
          <USelect
            v-if="cycleItems.length"
            v-model="filter.cycleId"
            icon="i-lucide-refresh-cw"
            :items="cycleItems"
            :placeholder="t('tasks.fields.cycle')"
            class="min-w-24"
          />
          <USelect
            v-if="releaseItems.length"
            v-model="filter.releaseId"
            icon="i-lucide-rocket"
            :items="releaseItems"
            :placeholder="t('tasks.fields.release')"
            class="min-w-24"
          />
          <UButton
            :label="t('approvals.filter')"
            icon="i-lucide-stamp"
            color="neutral"
            :variant="filter.awaitingApproval ? 'soft' : 'outline'"
            :aria-pressed="!!filter.awaitingApproval"
            @click="filter.awaitingApproval = filter.awaitingApproval ? undefined : true"
          />
          <UButton
            :label="t('common.export')"
            icon="i-lucide-download"
            color="neutral"
            variant="outline"
            :to="tasksUrl(project.id, filter)"
            external
            download
          />
          <TasksViews
            v-model:filter="filter"
            v-model:sort="sort"
            v-model:layout="layout"
            v-model:display="display"
            :project-id="project.id"
          />
        </div>
      </div>
      <TasksQuickAdd
        v-if="project && !viewOff && showQuickAdd"
        :project="project"
        :members="members"
        :labels="labels"
        :milestones="planning.milestones"
        @expand="createTask"
      />
      <NuxtPage
        v-if="project && !viewOff"
        v-model:sort="sort"
        v-model:layout="layout"
        :project="project"
        :tasks="showFilters ? visibleTasks : tasks"
        :members="members"
        :labels="labels"
        :planning="planning"
        :update="update"
        :bulk="bulk"
        @open="openTask"
        @filter="showTasks"
        @create="createTask"
      />
      <TasksCreateModal
        v-if="project"
        v-model:open="createOpen"
        :project="project"
        :members="members"
        :labels="labels"
        :planning="planning"
        :defaults="createDefaults"
        @created="openTask"
      />
    </template>
  </UDashboardPanel>
</template>
