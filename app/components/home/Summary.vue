<script setup lang="ts">
const props = defineProps<{ overview: Overview }>()

const { user } = useUserSession()
const colorMode = useColorMode()

const greeting = computed(() => {
  const hour = new Date().getHours()
  return hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening'
})

const summary = computed(() => {
  const [overdue, thisWeek] = props.overview.workload
  const open = props.overview.openTasks.length
  if (!open) return 'No open task assigned to you.'
  const parts = [`${open} open task${open > 1 ? 's' : ''}`]
  if (thisWeek?.count) parts.push(`${thisWeek.count} due this week`)
  if (overdue?.count) parts.push(`${overdue.count} overdue`)
  return `${parts.join(', ')}.`
})
</script>

<template>
  <div class="relative -mx-4 -mt-4 overflow-hidden px-4 pt-16 pb-12 sm:-mx-6 sm:-mt-6 sm:px-6">
    <ClientOnly>
      <BitsAurora
        class="pointer-events-none absolute! inset-0"
        :color-stops="['#00C16A', '#75EDAE', '#00A155']"
        :light-mode="colorMode.value === 'light'"
        :height="0.6"
        :opacity="0.6"
        :speed="0.5"
        :mouse-interaction="false"
      />
    </ClientOnly>
    <div class="relative">
      <h1 class="text-2xl font-semibold text-highlighted sm:text-3xl">
        {{ greeting }}, <BitsGradientText :colors="['#00DC82', '#00A155', '#75EDAE']" :animation-speed="6">
          {{ user?.name }}
        </BitsGradientText>
      </h1>
      <p class="mt-1 text-sm text-muted">
        {{ summary }}
      </p>
    </div>
  </div>
</template>
