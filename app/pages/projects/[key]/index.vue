<script setup lang="ts">
import type { BulkTaskChanges } from '#shared/schemas/tasks'

defineOptions({ inheritAttrs: false })

const props = defineProps<{
  project: ProjectItem
  tasks: TaskItem[]
  members: MemberItem[]
  labels: LabelItem[]
  planning: { milestones: MilestoneItem[] }
  bulk?: { update: (taskIds: string[], changes: BulkTaskChanges) => Promise<void>, remove: (taskIds: string[]) => Promise<void> }
  update: (task: TaskItem, changes: TaskChanges) => Promise<void>
}>()
const emit = defineEmits<{ open: [task: TaskItem] }>()
const mergeRequests = useTaskMergeRequests(() => props.project.id)
</script>

<template>
  <TasksTable
    :tasks="tasks"
    :members="members"
    :labels="labels"
    :bulk="bulk"
    :milestones="planning.milestones"
    :layout-of="project.id"
    :merge-requests="mergeRequests"
    :fields="project.customFields"
    :update="update"
    @open="task => emit('open', task)"
  />
</template>
