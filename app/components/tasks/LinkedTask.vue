<script setup lang="ts">
defineProps<{ task: Pick<TaskItem['blockedBy'][number], 'ref' | 'title' | 'status' | 'dueDate'>, due?: boolean }>()

const { t } = useI18n()
</script>

<template>
  <NuxtLink :to="taskPath(task.ref)" class="flex items-center gap-2 px-3 py-2 text-sm hover:bg-elevated/50">
    <UIcon :name="statusMeta[task.status].icon" class="size-4 shrink-0" :class="statusMeta[task.status].iconClass" />
    <span class="text-muted shrink-0">{{ task.ref }}</span>
    <span class="truncate">{{ task.title }}</span>
    <template v-if="due">
      <TasksDueDate v-if="task.dueDate" :date="task.dueDate" class="ms-auto shrink-0" />
      <span v-else class="ms-auto shrink-0 text-dimmed">{{ t('tasks.noDueDate') }}</span>
    </template>
  </NuxtLink>
</template>
