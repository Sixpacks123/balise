<script setup lang="ts">
import type { DropdownMenuItem, NavigationMenuItem } from '@nuxt/ui'
import type { TaskFilter } from '#shared/schemas/planning'
import type { CreateTaskInput } from '#shared/schemas/tasks'
import { taskStatuses } from '#shared/schemas/tasks'

const route = useRoute()
const router = useRouter()
const key = computed(() => String(route.params.key).toUpperCase())

const { current } = useWorkspaces()
const toast = useToast()
const { projects } = useProjects()
const { members } = useMembers()
const { labels } = useLabels()
const project = computed(() => projects.value.find(p => p.key === key.value))
const { tasks, update } = useTasks(() => project.value?.id)
const planningData = usePlanning(() => project.value?.id)
const planning = computed(() => ({
  milestones: planningData.milestones.value,
  cycles: planningData.cycles.value,
  releases: planningData.releases.value
}))

const filter = ref<TaskFilter>({})
const { tasksUrl } = useExports()
const hasFilter = computed(() => Object.values(filter.value).some(value => Array.isArray(value) ? value.length : value))

const visibleTasks = computed(() => {
  const f = filter.value
  const q = f.q?.toLowerCase()
  return tasks.value.filter(task =>
    (!q || task.title.toLowerCase().includes(q) || task.ref.toLowerCase() === q)
    && (!f.status?.length || f.status.includes(task.status))
    && (!f.assigneeId || task.assigneeId === f.assigneeId)
    && (!f.labelId || task.labelIds.includes(f.labelId))
    && (!f.milestoneId || task.milestoneId === f.milestoneId)
    && (!f.cycleId || task.cycleId === f.cycleId)
    && (!f.releaseId || task.releaseIds.includes(f.releaseId))
  )
})

const links = computed<NavigationMenuItem[]>(() => [
  { label: 'List', icon: 'i-lucide-list', to: `/projects/${key.value}`, exact: true },
  { label: 'Board', icon: 'i-lucide-square-kanban', to: `/projects/${key.value}/board` },
  { label: 'Calendar', icon: 'i-lucide-calendar', to: `/projects/${key.value}/calendar` },
  { label: 'Roadmap', icon: 'i-lucide-milestone', to: `/projects/${key.value}/roadmap` },
  { label: 'Cycles', icon: 'i-lucide-refresh-cw', to: `/projects/${key.value}/cycles` },
  { label: 'GitLab', icon: 'i-simple-icons-gitlab', to: `/projects/${key.value}/gitlab` }
])

const taskViews = ['', '/board', '/calendar']
const showFilters = computed(() => taskViews.some(view => route.path === `/projects/${route.params.key}${view}`))

const statusItems = taskStatuses.map(status => ({ label: statusMeta[status].label, value: status }))
const memberItems = computed(() => members.value.map(m => ({ label: m.name, value: m.userId })))
const labelItems = computed(() => labels.value.map(l => ({ label: l.name, value: l.id })))
const milestoneItems = computed(() => planning.value.milestones.map(m => ({ label: m.name, value: m.id })))
const cycleItems = computed(() => planning.value.cycles.map(c => ({ label: c.name, value: c.id })))
const releaseItems = computed(() => planning.value.releases.map(r => ({ label: r.name, value: r.id })))

type SavedFilter = { id: string, name: string, filter: TaskFilter }
const filtersUrl = computed(() => `/api/workspaces/${current.value?.id}/saved-filters`)
const { data: savedFilters, refresh: refreshSavedFilters } = useFetch<SavedFilter[]>(filtersUrl, {
  query: computed(() => ({ projectId: project.value?.id })),
  default: () => [],
  immediate: !!project.value,
  watch: [() => project.value?.id]
})
const saveOpen = ref(false)
const filterName = ref('')

async function saveFilter() {
  try {
    await $fetch(filtersUrl.value, { method: 'POST', body: { projectId: project.value?.id, name: filterName.value, filter: filter.value } })
    filterName.value = ''
    saveOpen.value = false
    await refreshSavedFilters()
  } catch (error) {
    toast.add({ title: errorMessage(error), color: 'error' })
  }
}

async function deleteFilter(id: string) {
  await $fetch(`${filtersUrl.value}/${id}`, { method: 'DELETE' })
  await refreshSavedFilters()
}

const savedFilterItems = computed<DropdownMenuItem[][]>(() => [
  savedFilters.value.map(saved => ({
    label: saved.name,
    icon: 'i-lucide-filter',
    onSelect: () => {
      filter.value = { ...saved.filter }
    },
    slot: 'saved-filter' as const,
    id: saved.id
  })),
  [{ label: 'Save current filter', icon: 'i-lucide-save', disabled: !hasFilter.value, onSelect: () => {
    saveOpen.value = true
  } }]
])

function showTasks(change: TaskFilter) {
  filter.value = change
  router.push(`/projects/${key.value}`)
}

const createOpen = ref(false)
const createDefaults = ref<Partial<CreateTaskInput>>()

function createTask(defaults?: Partial<CreateTaskInput>) {
  createDefaults.value = defaults
  createOpen.value = true
}
const openRef = computed({
  get: () => typeof route.query.task === 'string' ? route.query.task : undefined,
  set: ref => router.replace({ query: { ...route.query, task: ref } })
})

const openTaskItem = computed(() => tasks.value.find(task => task.ref === openRef.value))

function openTask(task: TaskItem) {
  openRef.value = task.ref
}
</script>

<template>
  <UDashboardPanel :id="`project-${key}`">
    <template #header>
      <UDashboardNavbar :title="project?.name ?? key">
        <template #leading>
          <UDashboardSidebarCollapse />
        </template>
        <template #right>
          <UButton
            v-if="project && !project.archivedAt"
            label="New task"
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
      <UEmpty v-if="!project" icon="i-lucide-folder-x" title="Project not found" />
      <div v-else-if="showFilters" class="flex flex-wrap items-center justify-between gap-1.5">
        <UInput
          v-model="filter.q"
          icon="i-lucide-search"
          placeholder="Filter tasks..."
          class="max-w-sm"
        />
        <div class="flex flex-wrap items-center gap-1.5">
          <UButton
            v-if="hasFilter"
            label="Clear"
            icon="i-lucide-x"
            color="neutral"
            variant="ghost"
            @click="filter = {}"
          />
          <USelect
            v-model="filter.status"
            :items="statusItems"
            multiple
            placeholder="Status"
            class="min-w-28"
          />
          <USelect
            v-model="filter.assigneeId"
            :items="memberItems"
            placeholder="Assignee"
            class="min-w-28"
          />
          <USelect
            v-model="filter.labelId"
            :items="labelItems"
            placeholder="Label"
            class="min-w-24"
          />
          <USelect
            v-if="milestoneItems.length"
            v-model="filter.milestoneId"
            :items="milestoneItems"
            placeholder="Milestone"
            class="min-w-28"
          />
          <USelect
            v-if="cycleItems.length"
            v-model="filter.cycleId"
            :items="cycleItems"
            placeholder="Cycle"
            class="min-w-24"
          />
          <USelect
            v-if="releaseItems.length"
            v-model="filter.releaseId"
            :items="releaseItems"
            placeholder="Release"
            class="min-w-24"
          />
          <UButton
            label="Export"
            icon="i-lucide-download"
            color="neutral"
            variant="outline"
            :to="tasksUrl(project.id, filter)"
            external
            download
          />
          <UDropdownMenu :items="savedFilterItems" :content="{ align: 'end' }">
            <UButton
              label="Saved filters"
              color="neutral"
              variant="outline"
              trailing-icon="i-lucide-chevron-down"
            />
            <template #saved-filter-trailing="{ item }">
              <UButton
                icon="i-lucide-x"
                size="xs"
                color="neutral"
                variant="ghost"
                aria-label="Delete filter"
                @click.stop="deleteFilter((item as { id: string }).id)"
              />
            </template>
          </UDropdownMenu>
        </div>
      </div>
      <NuxtPage
        v-if="project"
        :project="project"
        :tasks="showFilters ? visibleTasks : tasks"
        :members="members"
        :labels="labels"
        :planning="planning"
        :update="update"
        @open="openTask"
        @filter="showTasks"
        @create="createTask"
      />
      <TasksSlideover
        :task="openTaskItem"
        :tasks="tasks"
        :members="members"
        :labels="labels"
        :planning="planning"
        :update="update"
        @close="openRef = undefined"
        @open="openTask"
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
      <UModal v-model:open="saveOpen" title="Save filter">
        <template #body>
          <form class="flex items-end gap-2" @submit.prevent="saveFilter">
            <UFormField label="Name" class="flex-1">
              <UInput v-model="filterName" class="w-full" autofocus />
            </UFormField>
            <UButton type="submit" label="Save" :disabled="!filterName.trim()" />
          </form>
        </template>
      </UModal>
    </template>
  </UDashboardPanel>
</template>
