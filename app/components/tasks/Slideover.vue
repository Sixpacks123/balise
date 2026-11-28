<script setup lang="ts">
import type { TaskPriority, TaskRecurrence, TaskStatus } from '#shared/schemas/tasks'

const props = defineProps<{
  task?: TaskItem
  members: MemberItem[]
  labels: LabelItem[]
  planning: { milestones: MilestoneItem[], cycles: CycleItem[], releases: ReleaseItem[] }
  update: (task: TaskItem, changes: TaskChanges) => Promise<void>
}>()
const emit = defineEmits<{ close: [] }>()

const { canEdit, canSeeEpics } = usePermissions()
const { epics } = useEpics()
const { t } = useI18n()

const title = ref('')
watch(() => props.task, (task) => {
  title.value = task?.title ?? ''
}, { immediate: true })

function save(changes: TaskChanges) {
  if (props.task) {
    props.update(props.task, changes)
  }
}
</script>

<template>
  <USlideover
    :open="!!task"
    :title="task?.ref"
    :ui="{ content: 'sm:max-w-xl' }"
    @update:open="open => !open && emit('close')"
  >
    <template #actions>
      <UButton
        v-if="task"
        :label="t('tasks.open')"
        icon="i-lucide-maximize-2"
        size="sm"
        color="neutral"
        variant="outline"
        :to="taskPath(task.ref)"
      />
    </template>

    <template #body>
      <div v-if="task" class="space-y-6">
        <UInput
          v-model="title"
          size="xl"
          variant="ghost"
          class="w-full"
          :disabled="!canEdit"
          @change="title.trim() && title !== task.title && save({ title: title.trim() })"
        />

        <TasksFields
          :status="task.status"
          :priority="task.priority"
          :assignee-id="task.assigneeId"
          :due-date="task.dueDate"
          :recurrence="task.recurrence"
          :label-ids="task.labelIds"
          :milestone-id="task.milestoneId"
          :cycle-id="task.cycleId"
          :release-ids="task.releaseIds"
          :epic-id="task.epicId"
          :members="members"
          :labels="labels"
          :planning="planning"
          :epics="canSeeEpics ? epics : undefined"
          :class="{ 'pointer-events-none opacity-75': !canEdit }"
          @update:status="(status: TaskStatus) => save({ status })"
          @update:priority="(priority: TaskPriority) => save({ priority })"
          @update:assignee-id="(assigneeId: string | null) => save({ assigneeId })"
          @update:due-date="(dueDate: string | null) => save({ dueDate })"
          @update:recurrence="(recurrence: TaskRecurrence | null) => save({ recurrence })"
          @update:label-ids="(labelIds: string[]) => save({ labelIds })"
          @update:milestone-id="(milestoneId: string | null) => save({ milestoneId })"
          @update:cycle-id="(cycleId: string | null) => save({ cycleId })"
          @update:release-ids="(releaseIds: string[]) => save({ releaseIds })"
          @update:epic-id="(epicId: string | null) => save({ epicId })"
        />

        <section class="space-y-2">
          <h3 class="text-sm font-medium text-highlighted">
            {{ t('tasks.fields.description') }}
          </h3>
          <TasksMarkdown v-if="task.description" :value="task.description" />
          <p v-else class="text-sm text-muted">
            {{ t('tasks.noDescription') }}
          </p>
        </section>

        <UButton
          :label="t('tasks.openFull')"
          trailing-icon="i-lucide-arrow-right"
          color="neutral"
          variant="link"
          class="p-0"
          :to="taskPath(task.ref)"
        />
      </div>
    </template>
  </USlideover>
</template>
