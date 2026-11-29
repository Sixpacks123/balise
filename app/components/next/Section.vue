<script setup lang="ts">
defineProps<{ title: string, description: string, icon: string, count: number }>()
</script>

<template>
  <UPageCard
    :description="description"
    :icon="icon"
    variant="subtle"
    :ui="{ container: 'gap-y-3', title: 'flex items-center gap-2' }"
  >
    <template #title>
      {{ title }}
      <UBadge
        :label="String(count)"
        color="neutral"
        variant="subtle"
        size="sm"
      />
    </template>
    <ul role="list" class="divide-y divide-default">
      <slot />
    </ul>
  </UPageCard>
</template>
