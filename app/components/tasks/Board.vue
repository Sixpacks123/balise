<script setup lang="ts">
import { LayoutGroup, motion } from 'motion-v'
import { taskStatuses, type TaskStatus } from '#shared/schemas/tasks'

const props = defineProps<{
  tasks: TaskItem[]
  members: MemberItem[]
  labels: LabelItem[]
  update: (task: TaskItem, changes: TaskChanges) => Promise<void>
  mergeRequests?: Record<string, TaskMergeRequest>
}>()
const emit = defineEmits<{ open: [task: TaskItem] }>()

const columns = taskStatuses.filter(status => status !== 'canceled')

const columnTints: Record<TaskStatus, string> = {
  backlog: 'bg-elevated/60',
  todo: 'bg-info/8',
  in_progress: 'bg-warning/8',
  in_review: 'bg-secondary/8',
  done: 'bg-success/8',
  canceled: 'bg-elevated/60'
}

function columnTasks(status: TaskStatus) {
  return props.tasks.filter(task => task.status === status).sort((a, b) => a.position - b.position)
}

const { canEdit } = usePermissions()
const dragged = ref<TaskItem>()
const target = ref<TaskStatus>()

function drop(status: TaskStatus, before?: TaskItem) {
  const task = dragged.value
  dragged.value = undefined
  target.value = undefined
  if (!task || task === before) {
    return
  }
  const others = columnTasks(status).filter(t => t.id !== task.id)
  const index = before ? others.indexOf(before) : others.length
  const previous = others[index - 1]?.position
  const next = others[index]?.position
  const position = previous === undefined
    ? (next === undefined ? 0 : next - 1)
    : (next === undefined ? previous + 1 : (previous + next) / 2)
  props.update(task, { status, position })
}

const activeId = ref<string>()
const ordered = computed(() => columns.flatMap(status => columnTasks(status)))

function move(step: number) {
  const list = ordered.value
  if (!list.length) return
  const index = list.findIndex(task => task.id === activeId.value)
  activeId.value = list[index === -1 ? 0 : Math.min(list.length - 1, Math.max(0, index + step))]!.id
  nextTick(() => document.getElementById(`board-${activeId.value}`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' }))
}

function active() {
  return ordered.value.find(task => task.id === activeId.value)
}

useShortcuts('shortcuts.groups.board', () => props.tasks.length
  ? [
      { keys: 'j', label: 'shortcuts.next', run: () => move(1) },
      { keys: 'k', label: 'shortcuts.previous', run: () => move(-1) },
      { keys: 'enter', label: 'shortcuts.open', run: () => active() && emit('open', active()!) },
      { keys: 'e', label: 'shortcuts.editTitle', run: () => active() && navigateTo({ path: taskPath(active()!.ref), query: { edit: 'title' } }) }
    ]
  : [])

function assigneeName(task: TaskItem) {
  return props.members.find(m => m.userId === task.assigneeId)?.name
}
</script>

<template>
  <LayoutGroup>
    <motion.div layout-scroll class="flex shrink-0 grow gap-4 overflow-x-auto">
      <section
        v-for="status in columns"
        :key="status"
        class="flex min-w-60 flex-1 flex-col gap-2 rounded-md p-2 ring-2 ring-transparent transition-shadow"
        :class="[columnTints[status], target === status && 'ring-primary/40']"
        @dragover.prevent="target = status"
        @dragleave.self="target = undefined"
        @drop="drop(status)"
      >
        <h2 class="flex items-center gap-1.5 px-1.5 py-1 font-display text-base font-semibold text-highlighted">
          <UIcon :name="statusMeta[status].icon" class="size-4" :class="statusMeta[status].iconClass" />
          {{ statusMeta[status].label }}
          <UBadge
            :label="String(columnTasks(status).length)"
            :color="statusMeta[status].color"
            variant="solid"
            size="sm"
          />
        </h2>
        <motion.div
          v-for="task in columnTasks(status)"
          :key="task.id"
          :layout-id="task.id"
          layout="position"
          :initial="{ opacity: 0, scale: 0.97 }"
          :animate="{ opacity: dragged?.id === task.id ? 0.4 : 1, y: 0, scale: 1 }"
          :while-hover="{ y: -2 }"
          class="shrink-0"
        >
          <UCard
            :id="`board-${task.id}`"
            :draggable="canEdit"
            class="cursor-pointer rounded-sm shadow-xs transition-shadow hover:shadow-md"
            :class="activeId === task.id ? 'ring-2 ring-primary' : 'ring-0'"
            :ui="{ body: 'p-3 sm:p-3 space-y-2' }"
            @dragstart="dragged = task"
            @dragend="dragged = undefined; target = undefined"
            @drop.stop="drop(status, task)"
            @click="emit('open', task)"
          >
            <p class="text-sm text-highlighted">
              <UIcon v-if="openBlockers(task).length" name="i-lucide-lock" class="size-3.5 text-warning align-middle" />
              <ULink
                :to="taskPath(task.ref)"
                draggable="false"
                class="text-highlighted"
                @click.stop
              >
                {{ task.title }}
              </ULink>
            </p>
            <TasksLabels :label-ids="task.labelIds" :labels="labels" />
            <div class="flex items-center justify-between gap-2 text-xs text-muted">
              <span class="flex items-center gap-1.5">
                <UIcon
                  v-if="task.priority !== 'none'"
                  :name="priorityMeta[task.priority].icon"
                  class="size-4"
                  :class="priorityMeta[task.priority].iconClass"
                  :title="priorityMeta[task.priority].label"
                />
                {{ task.ref }}
                <GitlabMergeRequestBadge v-if="mergeRequests?.[task.id]" :merge-request="mergeRequests[task.id]!" />
                <TasksApprovalBadge v-if="task.approval" :approval="task.approval" />
              </span>
              <span class="flex items-center gap-2">
                <TasksDueDate v-if="task.dueDate" :date="task.dueDate" :done="status === 'done'" />
                <TasksAssignee v-if="assigneeName(task)" :name="assigneeName(task)!" compact />
              </span>
            </div>
          </UCard>
        </motion.div>
      </section>
    </motion.div>
  </LayoutGroup>
</template>
