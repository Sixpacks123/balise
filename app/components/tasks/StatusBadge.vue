<script setup lang="ts">
import type { TaskStatus } from '#shared/schemas/tasks'

defineProps<{ status: TaskStatus, size?: 'sm' | 'md' }>()
</script>

<template>
  <UBadge
    :label="statusMeta[status].label"
    :icon="statusMeta[status].icon"
    :color="statusMeta[status].color"
    variant="soft"
    :size="size ?? 'md'"
    class="rounded-full"
  />
</template>
