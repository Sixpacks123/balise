<script setup lang="ts">
const props = defineProps<{ workload: Overview['workload'] }>()

const { t, locale } = useI18n()

const data = computed(() => props.workload.map(week => ({
  week: week.week === null ? t('home.workload.late') : shortDate(week.week, locale.value),
  overdue: week.week === null ? week.count : 0,
  due: week.week === null ? 0 : week.count
})))
</script>

<template>
  <UPageCard :title="t('home.workload.title')" :description="t('home.workload.description')" variant="subtle">
    <UChart
      type="bar"
      :data="data"
      index="week"
      :categories="[{ key: 'overdue', label: t('home.workload.overdue'), color: 'error' }, { key: 'due', label: t('home.workload.due'), color: 'primary' }]"
      stacked
      :legend="false"
      :height="200"
      :format="value => Number.isInteger(value) ? String(value) : ''"
      :aria-label="t('home.workload.aria')"
    />
  </UPageCard>
</template>
