<script setup lang="ts">
import { VisArea, VisAxis, VisCrosshair, VisLine, VisTooltip, VisXYContainer } from '@unovis/vue'

type Week = { week: string, count: number }

const props = defineProps<{ weeks: Week[] }>()

const cardRef = useTemplateRef<HTMLElement | null>('cardRef')
const { width } = useElementSize(cardRef)

const total = computed(() => props.weeks.reduce((sum, week) => sum + week.count, 0))

const x = (_: Week, i: number) => i
const y = (week: Week) => week.count

function label(week?: Week) {
  return week ? new Date(`${week.week}T00:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : ''
}

const xTicks = (i: number) => label(props.weeks[i])
const template = (week: Week) => `Week of ${label(week)}: ${week.count} done`
</script>

<template>
  <UCard :ui="{ root: 'overflow-visible', body: '!px-0 !pt-0 !pb-3' }">
    <template #header>
      <p class="text-xs text-muted uppercase mb-1.5">
        Tasks I completed
      </p>
      <p class="text-3xl text-highlighted font-semibold">
        {{ total }}
      </p>
    </template>

    <div ref="cardRef">
      <VisXYContainer
        :data="weeks"
        :padding="{ top: 40 }"
        class="h-64"
        :width="width"
      >
        <VisLine :x="x" :y="y" color="var(--ui-primary)" />
        <VisArea
          :x="x"
          :y="y"
          color="var(--ui-primary)"
          :opacity="0.1"
        />
        <VisAxis type="x" :x="x" :tick-format="xTicks" />
        <VisCrosshair color="var(--ui-primary)" :template="template" />
        <VisTooltip />
      </VisXYContainer>
    </div>
  </UCard>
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
