<script setup lang="ts">
defineProps<{ name: string, compact?: boolean }>()
</script>

<template>
  <span class="inline-flex items-center gap-2 min-w-0" :title="name">
    <UAvatar :alt="name" :color="avatarColor(name)" :size="compact ? '2xs' : 'xs'" />
    <span v-if="!compact" class="truncate">{{ name }}</span>
  </span>
</template>
