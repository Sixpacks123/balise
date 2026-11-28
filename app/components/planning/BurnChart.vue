<script setup lang="ts">
type Day = PlanningReport['days'][number]

const props = defineProps<{ days: Day[], total: number, mode: 'burnup' | 'burndown' }>()

const { t, locale } = useI18n()

const data = computed(() => props.days.map(day => ({
  date: shortDate(day.date, locale.value),
  remaining: day.scope === null || day.done === null ? null : day.scope - day.done,
  scope: day.scope,
  done: day.done,
  idealLeft: day.idealLeft,
  idealDone: Math.round((props.total - day.idealLeft) * 10) / 10
})))

const ideal = { label: t('planning.chartIdeal'), color: 'var(--ui-text-dimmed)' }
const categories = computed(() => props.mode === 'burndown'
  ? [{ key: 'remaining' as const, label: t('planning.chartRemaining') }, { key: 'idealLeft' as const, ...ideal }]
  : [{ key: 'done' as const, label: t('planning.chartDone') }, { key: 'scope' as const, label: t('planning.chartScope'), color: 'var(--ui-chart-2)' }, { key: 'idealDone' as const, ...ideal }])
</script>

<template>
  <UChart
    :data="data"
    index="date"
    :categories="categories"
    :height="224"
    :y-label="t('planning.chartTasks')"
    :format="value => Number.isInteger(value) ? String(value) : String(Math.round(value * 10) / 10)"
  />
</template>
