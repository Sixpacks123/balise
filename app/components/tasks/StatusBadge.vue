<script setup lang="ts">
const props = defineProps<{ status: StatusLike, size?: 'sm' | 'md' }>()

const view = computed(() => statusView(props.status))
</script>

<template>
  <UBadge
    :label="view.label"
    :icon="view.icon"
    :color="view.color"
    variant="soft"
    :size="size ?? 'md'"
    class="rounded-full"
  />
</template>
