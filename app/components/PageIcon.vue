<script setup lang="ts">
const props = defineProps<{
  icon: string
  color?: 'primary' | 'accent' | 'pop' | 'info' | 'warning' | 'success' | 'neutral'
}>()

const tints = {
  primary: 'bg-primary/10 text-primary',
  accent: 'bg-accent/10 text-accent',
  pop: 'bg-pop/10 text-pop',
  info: 'bg-info/10 text-info',
  warning: 'bg-warning/10 text-warning',
  success: 'bg-success/10 text-success',
  neutral: 'bg-elevated text-toned'
}
</script>

<template>
  <span class="flex size-8 shrink-0 items-center justify-center rounded-xl" :class="tints[props.color ?? 'neutral']">
    <UIcon :name="icon" class="size-4.5" />
  </span>
</template>
