<script setup lang="ts">
import type { TaskPriority } from '#shared/schemas/tasks'

defineProps<{ priority: TaskPriority, size?: 'sm' | 'md' }>()
</script>

<template>
  <UBadge
    :label="priorityMeta[priority].label"
    :icon="priorityMeta[priority].icon"
    :color="priorityMeta[priority].color"
    :variant="priority === 'urgent' ? 'solid' : 'soft'"
    :size="size ?? 'md'"
    class="rounded-full"
  />
</template>
