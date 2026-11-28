<script setup lang="ts">
const props = defineProps<{ weeks: Overview['completedPerWeek'] }>()

const { t, locale } = useI18n()

const total = computed(() => props.weeks.reduce((sum, week) => sum + week.count, 0))
const data = computed(() => props.weeks.map(week => ({ week: shortDate(week.week, locale.value), done: week.count })))
</script>

<template>
  <UPageCard variant="subtle" :ui="{ container: 'gap-y-4' }">
    <div>
      <p class="text-sm text-muted">
        {{ t('home.completed.title') }}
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
      :categories="[{ key: 'done', label: t('home.completed.done') }]"
      curve="monotone"
      :height="200"
      :y-axis="false"
      :aria-label="t('home.completed.aria')"
    />
  </UPageCard>
</template>
