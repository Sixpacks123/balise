<script setup lang="ts">
import type { NavigationMenuItem } from '@nuxt/ui'
import { taskStatuses, type TaskStatus } from '#shared/schemas/tasks'

const route = useRoute()
const router = useRouter()
const key = computed(() => String(route.params.key).toUpperCase())

const { projects } = useProjects()
const { members } = useMembers()
const { labels } = useLabels()
const project = computed(() => projects.value.find(p => p.key === key.value))
const { tasks, update } = useTasks(() => project.value?.id)

const search = ref('')
const statusFilter = ref<TaskStatus[]>([])
const assigneeFilter = ref<string>()
const labelFilter = ref<string>()

const visibleTasks = computed(() => tasks.value.filter(task =>
  (!search.value || task.title.toLowerCase().includes(search.value.toLowerCase()) || task.ref === search.value.toUpperCase())
  && (!statusFilter.value.length || statusFilter.value.includes(task.status))
  && (!assigneeFilter.value || task.assigneeId === assigneeFilter.value)
  && (!labelFilter.value || task.labelIds.includes(labelFilter.value))
))

const links = computed<NavigationMenuItem[]>(() => [
  { label: 'List', icon: 'i-lucide-list', to: `/projects/${key.value}`, exact: true },
  { label: 'Board', icon: 'i-lucide-square-kanban', to: `/projects/${key.value}/board` },
  { label: 'GitLab', icon: 'i-simple-icons-gitlab', to: `/projects/${key.value}/gitlab` }
])

const showFilters = computed(() => !route.path.endsWith('/gitlab'))

const statusItems = taskStatuses.map(status => ({ label: statusMeta[status].label, value: status }))
const memberItems = computed(() => members.value.map(m => ({ label: m.name, value: m.userId })))
const labelItems = computed(() => labels.value.map(l => ({ label: l.name, value: l.id })))

const createOpen = ref(false)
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
            @click="createOpen = true"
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
          v-model="search"
          icon="i-lucide-search"
          placeholder="Filter tasks..."
          class="max-w-sm"
        />
        <div class="flex flex-wrap items-center gap-1.5">
          <UButton
            v-if="search || statusFilter.length || assigneeFilter || labelFilter"
            label="Clear"
            icon="i-lucide-x"
            color="neutral"
            variant="ghost"
            @click="search = ''; statusFilter = []; assigneeFilter = undefined; labelFilter = undefined"
          />
          <USelect
            v-model="statusFilter"
            :items="statusItems"
            multiple
            placeholder="Status"
            class="min-w-32"
          />
          <USelect
            v-model="assigneeFilter"
            :items="memberItems"
            placeholder="Assignee"
            class="min-w-32"
          />
          <USelect
            v-model="labelFilter"
            :items="labelItems"
            placeholder="Label"
            class="min-w-28"
          />
        </div>
      </div>
      <NuxtPage
        v-if="project"
        :project="project"
        :tasks="visibleTasks"
        :members="members"
        :labels="labels"
        :update="update"
        @open="openTask"
      />
      <TasksCreateModal
        v-if="project"
        v-model:open="createOpen"
        :project="project"
        :members="members"
        :labels="labels"
        @created="openTask"
      />
      <TasksSlideover
        :task="openTaskItem"
        :members="members"
        :labels="labels"
        :update="update"
        @close="openRef = undefined"
      />
    </template>
  </UDashboardPanel>
</template>
