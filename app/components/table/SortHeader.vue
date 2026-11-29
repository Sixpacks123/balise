<script setup lang="ts">
/** The part of a `UTable` column that sorting needs. */
type SortableColumn = { getIsSorted: () => false | 'asc' | 'desc', toggleSorting: (desc?: boolean) => void }

const props = defineProps<{ column: SortableColumn, label: string }>()

const sorted = computed(() => props.column.getIsSorted())
</script>

<template>
  <UButton
    :color="sorted ? 'primary' : 'neutral'"
    variant="link"
    size="xs"
    :label="label"
    :trailing-icon="sorted === 'asc' ? 'i-lucide-arrow-up' : 'i-lucide-arrow-down'"
    :class="['group -mx-0.5 p-0 font-medium tracking-wide uppercase', !sorted && 'text-muted']"
    :ui="{ trailingIcon: ['size-3.5', !sorted && 'opacity-0 group-hover:opacity-100'] }"
    @click="column.toggleSorting(sorted === 'asc')"
  />
</template>
