<script setup lang="ts">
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

function columnTasks(status: TaskStatus) {
  return props.tasks.filter(task => task.status === status).sort((a, b) => a.position - b.position)
}

const { canEdit } = usePermissions()
const dragged = ref<TaskItem>()

function drop(status: TaskStatus, before?: TaskItem) {
  const task = dragged.value
  dragged.value = undefined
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

function assigneeName(task: TaskItem) {
  return props.members.find(m => m.userId === task.assigneeId)?.name
}
</script>

<template>
  <div class="flex gap-4 overflow-x-auto h-full">
    <section
      v-for="status in columns"
      :key="status"
      class="flex flex-col gap-2 flex-1 min-w-60 rounded-md bg-elevated/50 p-2"
      @dragover.prevent
      @drop="drop(status)"
    >
      <h2 class="flex items-center gap-1.5 px-1 text-sm font-medium text-highlighted">
        <UIcon :name="statusMeta[status].icon" class="size-4" />
        {{ statusMeta[status].label }}
        <span class="text-muted">{{ columnTasks(status).length }}</span>
      </h2>
      <UCard
        v-for="task in columnTasks(status)"
        :key="task.id"
        :draggable="canEdit"
        class="cursor-pointer"
        :ui="{ body: 'p-3 sm:p-3 space-y-2' }"
        @dragstart="dragged = task"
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
        <div class="flex items-center justify-between text-xs text-muted">
          <span class="flex items-center gap-2">
            {{ task.ref }}
            <GitlabMergeRequestBadge v-if="mergeRequests?.[task.id]" :merge-request="mergeRequests[task.id]!" />
          </span>
          <span class="flex items-center gap-2">
            <UIcon v-if="task.priority !== 'none'" :name="priorityMeta[task.priority].icon" class="size-4" />
            <span v-if="task.dueDate">{{ task.dueDate }}</span>
            <UAvatar v-if="assigneeName(task)" :alt="assigneeName(task)" size="2xs" />
          </span>
        </div>
      </UCard>
    </section>
  </div>
</template>
