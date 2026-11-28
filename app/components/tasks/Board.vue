<script setup lang="ts">
import { LayoutGroup, MotionConfig, motion } from 'motion-v'
import { taskStatuses } from '#shared/schemas/tasks'

const props = defineProps<{
  tasks: TaskItem[]
  members: MemberItem[]
  labels: LabelItem[]
  update: (task: TaskItem, changes: TaskChanges) => Promise<void>
  /** Statuses of the project: one column each. Without them, one column per category, for tasks of several projects. */
  statuses?: ProjectStatusItem[]
  mergeRequests?: Record<string, TaskMergeRequest>
}>()
const emit = defineEmits<{ open: [task: TaskItem] }>()

type Column = { id: string, view: Meta, done: boolean, changes: TaskChanges }

const columns = computed<Column[]>(() => props.statuses
  ? props.statuses
      .filter(status => status.category !== 'canceled')
      .map(status => ({ id: status.id, view: statusView(status), done: status.category === 'done', changes: { statusId: status.id } }))
  : taskStatuses
      .filter(status => status !== 'canceled')
      .map(status => ({ id: status, view: statusMeta[status], done: status === 'done', changes: { status } })))

function columnTasks(column: Column) {
  return props.tasks
    .filter(task => (props.statuses ? task.statusId : task.status) === column.id)
    .sort((a, b) => a.position - b.position)
}

const { canEdit } = usePermissions()
const dragged = ref<TaskItem>()
const target = ref<string>()

const spring = { type: 'spring', stiffness: 520, damping: 38, mass: 0.8 } as const

function drop(column: Column, before?: TaskItem) {
  const task = dragged.value
  dragged.value = undefined
  target.value = undefined
  if (!task || task === before) {
    return
  }
  const others = columnTasks(column).filter(t => t.id !== task.id)
  const index = before ? others.indexOf(before) : others.length
  const previous = others[index - 1]?.position
  const next = others[index]?.position
  const position = previous === undefined
    ? (next === undefined ? 0 : next - 1)
    : (next === undefined ? previous + 1 : (previous + next) / 2)
  props.update(task, { ...column.changes, position })
}

function assigneeName(task: TaskItem) {
  return props.members.find(m => m.userId === task.assigneeId)?.name
}
</script>

<template>
  <MotionConfig reduced-motion="user" :transition="spring">
    <LayoutGroup>
      <div class="flex h-full gap-4 overflow-x-auto">
        <motion.section
          v-for="column in columns"
          :key="column.id"
          layout-scroll
          class="flex min-w-60 flex-1 flex-col gap-2 overflow-y-auto rounded-2xl p-2 ring-2 ring-transparent transition-shadow"
          :class="[colorTints[column.view.color], target === column.id && 'ring-primary/40']"
          @dragover.prevent="target = column.id"
          @dragleave.self="target = undefined"
          @drop="drop(column)"
        >
          <h2 class="flex items-center gap-1.5 px-1.5 py-1 font-display text-base font-semibold text-highlighted">
            <UIcon :name="column.view.icon" class="size-4" :class="column.view.iconClass" />
            {{ column.view.label }}
            <UBadge
              :label="String(columnTasks(column).length)"
              :color="column.view.color"
              variant="solid"
              size="sm"
            />
          </h2>
          <motion.div
            v-for="task in columnTasks(column)"
            :key="task.id"
            :layout-id="task.id"
            layout="position"
            :initial="{ opacity: 0, y: 12, scale: 0.97 }"
            :animate="{ opacity: dragged?.id === task.id ? 0.4 : 1, y: 0, scale: 1 }"
            :while-hover="{ y: -2 }"
            class="shrink-0"
          >
            <UCard
              :draggable="canEdit"
              class="cursor-pointer rounded-xl shadow-xs ring-0 transition-shadow hover:shadow-md"
              :ui="{ body: 'p-3 sm:p-3 space-y-2' }"
              @dragstart="dragged = task"
              @dragend="dragged = undefined; target = undefined"
              @drop.stop="drop(column, task)"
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
                </span>
                <span class="flex items-center gap-2">
                  <TasksDueDate v-if="task.dueDate" :date="task.dueDate" :done="column.done" />
                  <TasksAssignee v-if="assigneeName(task)" :name="assigneeName(task)!" compact />
                </span>
              </div>
            </UCard>
          </motion.div>
        </motion.section>
      </div>
    </LayoutGroup>
  </MotionConfig>
</template>
