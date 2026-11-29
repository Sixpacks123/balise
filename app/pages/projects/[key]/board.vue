<script setup lang="ts">
defineOptions({ inheritAttrs: false })

const props = defineProps<{
  project: ProjectItem
  tasks: TaskItem[]
  members: MemberItem[]
  labels: LabelItem[]
  update: (task: TaskItem, changes: TaskChanges) => Promise<void>
}>()
const emit = defineEmits<{ open: [task: TaskItem] }>()
const mergeRequests = useTaskMergeRequests(() => props.project.id)
</script>

<template>
  <TasksBoard
    :tasks="tasks"
    :members="members"
    :labels="labels"
    :update="update"
    :statuses="project.statuses"
    :merge-requests="mergeRequests"
    @open="task => emit('open', task)"
  />
</template>
