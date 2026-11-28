<script setup lang="ts">
const props = defineProps<{ workload: Overview['workload'] }>()

const data = computed(() => props.workload.map(week => ({
  week: week.week === null ? 'Late' : shortDate(week.week),
  overdue: week.week === null ? week.count : 0,
  due: week.week === null ? 0 : week.count
})))
</script>

<template>
  <UPageCard title="Workload" description="Open tasks by due week." variant="subtle">
    <UChart
      type="bar"
      :data="data"
      index="week"
      :categories="[{ key: 'overdue', label: 'Overdue', color: 'error' }, { key: 'due', label: 'Due', color: 'primary' }]"
      stacked
      :legend="false"
      :height="200"
      :format="value => Number.isInteger(value) ? String(value) : ''"
      aria-label="My open tasks by due week"
    />
  </UPageCard>
</template>
