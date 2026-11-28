<script setup lang="ts">
defineOptions({ inheritAttrs: false })

defineProps<{
  tasks: TaskItem[]
  members: MemberItem[]
  labels: LabelItem[]
  update: (task: TaskItem, changes: TaskChanges) => Promise<void>
}>()
const emit = defineEmits<{ open: [task: TaskItem] }>()
</script>

<template>
  <TasksBoard
    :tasks="tasks"
    :members="members"
    :labels="labels"
    :update="update"
    @open="task => emit('open', task)"
  />
</template>
