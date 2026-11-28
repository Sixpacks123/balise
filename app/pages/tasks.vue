<script setup lang="ts">
import type { TaskFilter } from '#shared/schemas/planning'
import { taskStatuses, type CreateTaskInput } from '#shared/schemas/tasks'

const route = useRoute()
const router = useRouter()

const { projects } = useProjects()
const { members } = useMembers()
const { labels } = useLabels()
const { canEdit } = usePermissions()
const { tasks, update, updateMany, removeMany } = useTasks('all')
const { user } = useUserSession()

const view = ref<'list' | 'board'>('list')
const viewItems = [
  { label: 'List', icon: 'i-lucide-list', value: 'list' },
  { label: 'Board', icon: 'i-lucide-square-kanban', value: 'board' }
]

const filter = ref<TaskFilter & { projectId?: string }>({})
const hasFilter = computed(() => Object.values(filter.value).some(value => Array.isArray(value) ? value.length : value))
const visibleTasks = computed(() => filterTasks(tasks.value, filter.value))

const projectItems = computed(() => projects.value.filter(p => !p.archivedAt).map(p => ({ label: `${p.key} · ${p.name}`, value: p.id })))
const statusItems = taskStatuses.map(status => ({ label: statusMeta[status].label, value: status }))
const memberItems = computed(() => members.value.map(m => ({ label: m.name, value: m.userId })))
const labelItems = computed(() => labels.value.map(l => ({ label: l.name, value: l.id })))

function onlyMine() {
  filter.value = { ...filter.value, assigneeId: user.value?.id, status: taskStatuses.filter(status => status !== 'done' && status !== 'canceled') }
}

const openRef = computed({
  get: () => typeof route.query.task === 'string' ? route.query.task : undefined,
  set: ref => router.replace({ query: { ...route.query, task: ref } })
})
const openTaskItem = computed(() => tasks.value.find(task => task.ref === openRef.value))
const { milestones, cycles, releases } = usePlanning(() => openTaskItem.value?.projectId)
const planning = computed(() => ({ milestones: milestones.value, cycles: cycles.value, releases: releases.value }))

function openTask(task: TaskItem) {
  openRef.value = task.ref
}

const openProject = computed(() => projects.value.find(p => p.id === openTaskItem.value?.projectId))
const createOpen = ref(false)
const createDefaults = ref<Partial<CreateTaskInput>>()

function createSubtask(defaults: Partial<CreateTaskInput>) {
  createDefaults.value = defaults
  createOpen.value = true
}
</script>

<template>
  <UDashboardPanel id="tasks">
    <template #header>
      <UDashboardNavbar title="Tasks">
        <template #leading>
          <UDashboardSidebarCollapse />
        </template>
        <template #right>
          <NotificationsButton />
        </template>
      </UDashboardNavbar>

      <UDashboardToolbar>
        <template #left>
          <UTabs
            v-model="view"
            :items="viewItems"
            :content="false"
            size="xs"
          />
        </template>
        <template #right>
          <UButton
            label="My open tasks"
            icon="i-lucide-user-check"
            color="neutral"
            variant="ghost"
            @click="onlyMine"
          />
        </template>
      </UDashboardToolbar>
    </template>

    <template #body>
      <div class="flex flex-wrap items-center justify-between gap-1.5">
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
            v-model="filter.projectId"
            :items="projectItems"
            placeholder="Project"
            class="min-w-32"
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
        </div>
      </div>

      <TasksTable
        v-if="view === 'list'"
        :tasks="visibleTasks"
        :members="members"
        :labels="labels"
        :bulk="canEdit ? { update: updateMany, remove: removeMany } : undefined"
        @open="openTask"
      />
      <TasksBoard
        v-else
        :tasks="visibleTasks"
        :members="members"
        :labels="labels"
        :update="update"
        @open="openTask"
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
        @create="createSubtask"
      />
      <TasksCreateModal
        v-if="openProject"
        v-model:open="createOpen"
        :project="openProject"
        :members="members"
        :labels="labels"
        :planning="planning"
        :defaults="createDefaults"
        @created="openTask"
      />
    </template>
  </UDashboardPanel>
</template>
