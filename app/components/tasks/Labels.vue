<script setup lang="ts">
const props = defineProps<{ labelIds: string[], labels: LabelItem[] }>()

const items = computed(() => props.labels.filter(label => props.labelIds.includes(label.id)))
</script>

<template>
  <div v-if="items.length" class="flex flex-wrap gap-1">
    <UBadge
      v-for="label in items"
      :key="label.id"
      :label="label.name"
      :color="label.color"
      icon="i-lucide-tag"
      variant="soft"
      size="sm"
      class="rounded-full"
    />
  </div>
</template>
