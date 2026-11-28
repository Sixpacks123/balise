<script setup lang="ts">
type Day = PlanningReport['days'][number]

const props = defineProps<{ days: Day[], mode: 'burnup' | 'burndown' }>()

const { t, locale } = useI18n()

const data = computed(() => {
  if (props.mode === 'burnup') {
    return props.days.map(day => ({ date: shortDate(day.date, locale.value), a: day.scope, b: day.done }))
  }
  const start = props.days[0]?.scope ?? 0
  const last = Math.max(props.days.length - 1, 1)
  return props.days.map((day, i) => ({
    date: shortDate(day.date, locale.value),
    a: day.scope === null || day.done === null ? null : day.scope - day.done,
    b: Math.round(start * (1 - i / last) * 10) / 10
  }))
})

const categories = computed(() => props.mode === 'burnup'
  ? [{ key: 'a' as const, label: t('planning.chartScope') }, { key: 'b' as const, label: t('planning.chartDone'), color: 'var(--ui-text-dimmed)' }]
  : [{ key: 'a' as const, label: t('planning.chartRemaining') }, { key: 'b' as const, label: t('planning.chartIdeal'), color: 'var(--ui-text-dimmed)' }])
</script>

<template>
  <UChart
    :data="data"
    index="date"
    :categories="categories"
    :height="224"
    :format="value => Number.isInteger(value) ? String(value) : String(Math.round(value * 10) / 10)"
  />
</template>
