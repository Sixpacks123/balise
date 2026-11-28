<script setup lang="ts">
import { labelScope } from '#shared/schemas/tasks'

const props = defineProps<{ labelIds: string[], labels: LabelItem[] }>()

const items = computed(() => props.labels
  .filter(label => props.labelIds.includes(label.id))
  .map((label) => {
    const scope = labelScope(label.name)
    return { ...label, scope, value: scope ? label.name.slice(scope.length + 2) : label.name }
  }))
</script>

<template>
  <div v-if="items.length" class="flex flex-wrap gap-1">
    <UBadge
      v-for="label in items"
      :key="label.id"
      :color="label.color"
      icon="i-lucide-tag"
      variant="soft"
      size="sm"
      class="rounded-full"
    >
      <span v-if="label.scope" class="opacity-70">{{ label.scope }} ·</span>
      {{ label.value }}
    </UBadge>
  </div>
</template>
