<script setup lang="ts">
import type { BulkTaskChanges } from '#shared/schemas/tasks'

defineOptions({ inheritAttrs: false })

defineProps<{
  tasks: TaskItem[]
  members: MemberItem[]
  labels: LabelItem[]
  planning: { milestones: MilestoneItem[] }
  bulk?: { update: (taskIds: string[], changes: BulkTaskChanges) => Promise<void>, remove: (taskIds: string[]) => Promise<void> }
}>()
const emit = defineEmits<{ open: [task: TaskItem] }>()
</script>

<template>
  <TasksTable
    :tasks="tasks"
    :members="members"
    :labels="labels"
    :bulk="bulk"
    :milestones="planning.milestones"
    @open="task => emit('open', task)"
  />
</template>
