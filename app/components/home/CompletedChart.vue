<script setup lang="ts">
const props = defineProps<{ weeks: Overview['completedPerWeek'] }>()

const total = computed(() => props.weeks.reduce((sum, week) => sum + week.count, 0))
const data = computed(() => props.weeks.map(week => ({ week: shortDate(week.week), done: week.count })))
</script>

<template>
  <UPageCard variant="subtle" :ui="{ container: 'gap-y-4' }">
    <div>
      <p class="text-sm text-muted">
        Completed in the last 8 weeks
      </p>
      <BitsCounter
        :value="total"
        :font-size="24"
        :font-weight="600"
        class="text-highlighted"
      />
    </div>
    <UChart
      type="area"
      :data="data"
      index="week"
      :categories="[{ key: 'done', label: 'Done' }]"
      curve="monotone"
      :height="200"
      :y-axis="false"
      aria-label="Tasks I completed per week"
    />
  </UPageCard>
</template>
