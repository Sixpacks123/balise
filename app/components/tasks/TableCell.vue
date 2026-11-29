<script setup lang="ts">
import { taskPriorities, taskStatuses, type TaskStatus } from '#shared/schemas/tasks'

const props = defineProps<{
  task: TaskItem
  column: 'title' | 'status' | 'priority' | 'assignee' | 'labels' | 'dueDate'
  members: MemberItem[]
  labels: LabelItem[]
  /** Statuses of the task's project; without them, the status menu offers the categories. */
  statuses?: ProjectStatusItem[]
}>()
const emit = defineEmits<{ update: [changes: TaskChanges] }>()

const { t } = useI18n()

const statusItems = computed(() => props.statuses
  ? props.statuses.map(status => ({ ...metaItem(statusView(status)), value: status.id }))
  : taskStatuses.map(value => ({ ...metaItem(statusMeta[value]), value })))

function setStatus(value: string) {
  emit('update', props.statuses ? { statusId: value } : { status: value as TaskStatus })
}
const priorityItems = computed(() => taskPriorities.map(value => ({ ...metaItem(priorityMeta[value]), value })))
const memberItems = computed(() => [
  { label: t('tasks.unassigned'), icon: 'i-lucide-user-x', value: null },
  ...props.members.map(m => ({ label: m.name, avatar: { alt: m.name, color: avatarColor(m.name) }, value: m.userId }))
])
const labelItems = computed(() => props.labels.map(l => ({ label: l.name, chip: { color: l.color }, value: l.id })))
const assignee = computed(() => props.members.find(m => m.userId === props.task.assigneeId))

/** Looks like the plain cell until hovered, like a Notion database. */
const trigger = {
  variant: 'ghost',
  size: 'sm',
  class: 'group/cell -mx-2 w-[calc(100%+1rem)] px-2 data-[state=open]:bg-elevated',
  ui: { trailingIcon: 'hidden', value: 'flex min-w-0', content: 'min-w-48' }
} as const

const dueInput = useTemplateRef('dueInput')

function pickDate() {
  const input = dueInput.value
  if (!input) return
  input.focus()
  input.showPicker?.()
}

function setDueDate(event: Event) {
  const value = (event.target as HTMLInputElement).value || null
  if (value !== props.task.dueDate) {
    emit('update', { dueDate: value })
  }
}

const renaming = ref(false)
const title = ref('')
const titleInput = useTemplateRef('titleInput')

function rename() {
  title.value = props.task.title
  renaming.value = true
  nextTick(() => {
    const input = titleInput.value?.inputRef
    input?.focus()
    input?.setSelectionRange(input.value.length, input.value.length)
  })
}

function saveTitle() {
  if (!renaming.value) return
  renaming.value = false
  const value = title.value.trim()
  if (value && value !== props.task.title) {
    emit('update', { title: value })
  }
}
</script>

<template>
  <div class="min-w-0" @click.stop>
    <template v-if="column === 'title'">
      <UInput
        v-if="renaming"
        ref="titleInput"
        v-model="title"
        size="sm"
        :maxlength="200"
        :aria-label="t('tasks.fields.title')"
        class="w-full"
        @keydown.enter.prevent="saveTitle"
        @keydown.esc.stop="renaming = false"
        @blur="saveTitle"
      />
      <div v-else class="group/title flex items-center gap-2">
        <ULink :to="taskPath(task.ref)" class="truncate text-highlighted font-medium">
          {{ task.title }}
        </ULink>
        <slot />
        <UButton
          icon="i-lucide-pencil"
          color="neutral"
          variant="ghost"
          size="xs"
          :aria-label="t('tasks.rename')"
          class="ms-auto shrink-0 opacity-0 group-hover/title:opacity-100 focus-visible:opacity-100"
          @click="rename"
        />
      </div>
    </template>

    <USelect
      v-else-if="column === 'status'"
      :model-value="statuses ? task.statusId : task.status"
      :items="statusItems"
      v-bind="trigger"
      :aria-label="t('tasks.fields.status')"
      @update:model-value="setStatus"
    >
      <TasksStatusBadge :status="{ category: task.status, name: task.statusName, color: task.statusColor }" />
    </USelect>

    <USelect
      v-else-if="column === 'priority'"
      :model-value="task.priority"
      :items="priorityItems"
      v-bind="trigger"
      :aria-label="t('tasks.fields.priority')"
      @update:model-value="priority => emit('update', { priority })"
    >
      <TasksPriorityBadge v-if="task.priority !== 'none'" :priority="task.priority" />
      <span v-else />
    </USelect>

    <USelectMenu
      v-else-if="column === 'assignee'"
      :model-value="task.assigneeId"
      :items="memberItems"
      value-key="value"
      v-bind="trigger"
      :search-input="{ placeholder: t('common.search') }"
      :aria-label="t('tasks.fields.assignee')"
      @update:model-value="(assigneeId: string | null) => emit('update', { assigneeId })"
    >
      <TasksAssignee v-if="assignee" :name="assignee.name" />
      <span v-else />
    </USelectMenu>

    <USelectMenu
      v-else-if="column === 'labels'"
      :model-value="task.labelIds"
      :items="labelItems"
      value-key="value"
      multiple
      v-bind="trigger"
      :search-input="{ placeholder: t('common.search') }"
      :aria-label="t('tasks.fields.labels')"
      @update:model-value="(labelIds: string[]) => emit('update', { labelIds })"
    >
      <TasksLabels :label-ids="task.labelIds" :labels="labels" />
    </USelectMenu>

    <UButton
      v-else-if="column === 'dueDate'"
      color="neutral"
      v-bind="trigger"
      :ui="{ base: 'relative' }"
      :aria-label="t('tasks.fields.dueDate')"
      @click="pickDate"
    >
      <TasksDueDate v-if="task.dueDate" :date="task.dueDate" :done="['done', 'canceled'].includes(task.status)" />
      <UIcon v-else name="i-lucide-calendar-plus" class="size-4 text-dimmed opacity-0 group-hover/cell:opacity-100" />
      <input
        ref="dueInput"
        type="date"
        tabindex="-1"
        aria-hidden="true"
        :value="task.dueDate ?? ''"
        class="pointer-events-none absolute inset-0 opacity-0"
        @change="setDueDate"
      >
    </UButton>
  </div>
</template>
