<script setup lang="ts">
const props = defineProps<{ progress: { total: number, done: number } }>()

const percent = computed(() => props.progress.total ? Math.round(props.progress.done / props.progress.total * 100) : 0)
</script>

<template>
  <div class="flex items-center gap-3 min-w-40">
    <UProgress :model-value="percent" size="sm" class="flex-1" />
    <span class="text-xs text-muted shrink-0">{{ progress.done }}/{{ progress.total }}</span>
  </div>
</template>
