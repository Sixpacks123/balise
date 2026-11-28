<script setup lang="ts">
defineOptions({ inheritAttrs: false })

defineProps<{ tasks: TaskItem[], members: MemberItem[], labels: LabelItem[] }>()
const emit = defineEmits<{ open: [task: TaskItem] }>()
</script>

<template>
  <TasksTable
    :tasks="tasks"
    :members="members"
    :labels="labels"
    @open="task => emit('open', task)"
  />
</template>
