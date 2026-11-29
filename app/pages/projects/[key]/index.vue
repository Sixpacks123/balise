<script setup lang="ts">
import type { TableLayout } from '#shared/schemas/layouts'
import type { ViewSort } from '#shared/schemas/planning'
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
const sort = defineModel<ViewSort | null>('sort', { default: null })
const layout = defineModel<TableLayout | null>('layout', { default: null })
const mergeRequests = useTaskMergeRequests(() => props.project.id)
</script>

<template>
  <TasksTable
    v-model:sort="sort"
    v-model:layout="layout"
    :tasks="tasks"
    :members="members"
    :labels="labels"
    :bulk="bulk"
    :milestones="planning.milestones"
    :layout-of="project.id"
    :merge-requests="mergeRequests"
    :update="update"
    @open="task => emit('open', task)"
  />
</template>
