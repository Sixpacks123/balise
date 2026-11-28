<script setup lang="ts">
import { CurveType } from '@unovis/ts'
import { VisAxis, VisCrosshair, VisLine, VisTooltip, VisXYContainer } from '@unovis/vue'

type Day = PlanningReport['days'][number]
type Point = { date: string, a: number | null, b: number | null }

const props = defineProps<{ days: Day[], mode: 'burnup' | 'burndown' }>()

const { t, locale } = useI18n()
const containerRef = useTemplateRef<HTMLElement | null>('containerRef')
const { width } = useElementSize(containerRef)

const points = computed<Point[]>(() => {
  if (props.mode === 'burnup') {
    return props.days.map(day => ({ date: day.date, a: day.scope, b: day.done }))
  }
  const start = props.days[0]?.scope ?? 0
  const last = Math.max(props.days.length - 1, 1)
  return props.days.map((day, i) => ({
    date: day.date,
    a: day.scope === null || day.done === null ? null : day.scope - day.done,
    b: Math.round(start * (1 - i / last) * 10) / 10
  }))
})

const series = computed(() => props.mode === 'burnup'
  ? { a: t('planning.chartScope'), b: t('planning.chartDone') }
  : { a: t('planning.chartRemaining'), b: t('planning.chartIdeal') })

const x = (_: Point, i: number) => i
const y = [(point: Point) => point.a ?? undefined, (point: Point) => point.b ?? undefined]
const colors = ['var(--ui-primary)', 'var(--ui-text-dimmed)']

function label(point?: Point) {
  return point ? new Date(`${point.date}T00:00:00`).toLocaleDateString(locale.value, { day: 'numeric', month: 'short' }) : ''
}

const xTicks = (i: number) => label(points.value[i])
const template = (point: Point) => `${label(point)}<br>${series.value.a}: ${point.a ?? '–'}<br>${series.value.b}: ${point.b ?? '–'}`
</script>

<template>
  <div ref="containerRef" class="space-y-2">
    <div class="flex gap-4 text-xs text-muted">
      <span class="flex items-center gap-1.5"><span class="size-2 rounded-full bg-primary" />{{ series.a }}</span>
      <span class="flex items-center gap-1.5"><span class="size-2 rounded-full bg-(--ui-text-dimmed)" />{{ series.b }}</span>
    </div>
    <VisXYContainer
      :data="points"
      :padding="{ top: 10 }"
      class="h-56"
      :width="width"
    >
      <VisLine
        :x="x"
        :y="y"
        :color="colors"
        :curve-type="CurveType.Linear"
      />
      <VisAxis
        type="x"
        :x="x"
        :tick-format="xTicks"
        :num-ticks="Math.min(points.length, 7)"
      />
      <VisAxis type="y" :tick-format="(value: number) => Number.isInteger(value) ? String(value) : ''" />
      <VisCrosshair :template="template" />
      <VisTooltip />
    </VisXYContainer>
  </div>
</template>

<style scoped>
.unovis-xy-container {
  --vis-crosshair-line-stroke-color: var(--ui-primary);
  --vis-crosshair-circle-stroke-color: var(--ui-bg);
  --vis-axis-grid-color: var(--ui-border);
  --vis-axis-tick-color: var(--ui-border);
  --vis-axis-tick-label-color: var(--ui-text-dimmed);
  --vis-tooltip-background-color: var(--ui-bg);
  --vis-tooltip-border-color: var(--ui-border);
  --vis-tooltip-text-color: var(--ui-text-highlighted);
}
</style>
