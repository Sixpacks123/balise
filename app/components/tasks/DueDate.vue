<script setup lang="ts">
const props = defineProps<{ date: string, done?: boolean }>()

const { d } = useI18n()
const color = computed(() => dueColor(props.date, props.done))
const label = computed(() => d(new Date(`${props.date}T00:00:00`), { day: 'numeric', month: 'short', year: props.date.slice(0, 4) === String(new Date().getFullYear()) ? undefined : 'numeric' }))
</script>

<template>
  <UBadge
    :label="label"
    :icon="color === 'error' ? 'i-lucide-calendar-x' : 'i-lucide-calendar'"
    :color="color"
    :variant="color === 'neutral' ? 'outline' : 'soft'"
    size="sm"
    class="rounded-full"
  />
</template>
