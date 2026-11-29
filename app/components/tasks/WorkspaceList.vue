<script setup lang="ts">
import type { TableLayout } from '#shared/schemas/layouts'
import type { ViewDisplay, ViewFilter, ViewSort } from '#shared/schemas/planning'
import { taskStatuses } from '#shared/schemas/tasks'

const { t } = useI18n()

const { projects } = useProjects()
const { members } = useMembers()
const { labels } = useLabels()
const { canEdit } = usePermissions()
const { tasks, update, updateMany, removeMany } = useTasks('all')
const { user } = useUserSession()

const display = ref<ViewDisplay>('list')
const viewItems = computed(() => [
  { label: t('projects.views.list'), icon: 'i-lucide-list', value: 'list' },
  { label: t('projects.views.board'), icon: 'i-lucide-square-kanban', value: 'board' }
])

const filter = ref<ViewFilter>({})
const sort = ref<ViewSort | null>(null)
const layout = ref<TableLayout | null>(null)
const hasFilter = computed(() => Object.values(filter.value).some(value => Array.isArray(value) ? value.length : value))
const visibleTasks = computed(() => filterTasks(tasks.value, filter.value))

const projectItems = computed(() => projects.value.filter(p => !p.archivedAt).map(p => ({ label: `${p.key} · ${p.name}`, value: p.id })))
const statusItems = computed(() => taskStatuses.map(status => ({ ...metaItem(statusMeta[status]), value: status })))
const memberItems = computed(() => members.value.map(m => ({ label: m.name, avatar: { alt: m.name, color: avatarColor(m.name) }, value: m.userId })))
const labelItems = computed(() => labels.value.map(l => ({ label: l.name, chip: { color: l.color }, value: l.id })))

function onlyMine() {
  filter.value = { ...filter.value, assigneeId: user.value?.id, status: taskStatuses.filter(status => status !== 'done' && status !== 'canceled') }
}
onlyMine()

function openTask(task: TaskItem) {
  return navigateTo(taskPath(task.ref))
}
</script>

<template>
  <div class="space-y-4">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <UTabs
        v-model="display"
        :items="viewItems"
        :content="false"
        size="xs"
        variant="link"
        color="secondary"
      />
      <div class="flex items-center gap-1.5">
        <UButton
          :label="t('tasks.myOpen')"
          icon="i-lucide-user-check"
          color="neutral"
          variant="ghost"
          @click="onlyMine"
        />
        <TasksViews
          v-model:filter="filter"
          v-model:sort="sort"
          v-model:layout="layout"
          v-model:display="display"
          :project-id="null"
        />
      </div>
    </div>

    <div class="flex flex-wrap items-center justify-between gap-1.5">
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
          v-model="filter.projectId"
          icon="i-lucide-folder"
          :items="projectItems"
          :placeholder="t('tasks.fields.project')"
          class="min-w-32"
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
      </div>
    </div>

    <TasksTable
      v-if="display === 'list'"
      v-model:sort="sort"
      v-model:layout="layout"
      :tasks="visibleTasks"
      :members="members"
      :labels="labels"
      layout-of="all"
      :bulk="canEdit ? { update: updateMany, remove: removeMany } : undefined"
      :update="update"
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
  </div>
</template>
