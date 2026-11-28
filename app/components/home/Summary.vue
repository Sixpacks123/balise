<script setup lang="ts">
const props = defineProps<{ overview: Overview }>()

const { t } = useI18n()
const { user } = useUserSession()
const colorMode = useColorMode()

const greeting = computed(() => {
  const hour = new Date().getHours()
  return `home.greeting.${hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening'}`
})

const summary = computed(() => {
  const [overdue, thisWeek] = props.overview.workload
  const open = props.overview.openTasks.length
  if (!open) return t('home.summary.none')
  const parts = [t('home.summary.open', open)]
  if (thisWeek?.count) parts.push(t('home.summary.dueThisWeek', { n: thisWeek.count }))
  if (overdue?.count) parts.push(t('home.summary.overdue', { n: overdue.count }))
  return `${parts.join(', ')}.`
})
</script>

<template>
  <div class="relative -mx-4 -mt-4 overflow-hidden px-4 pt-16 pb-12 sm:-mx-6 sm:-mt-6 sm:px-6">
    <ClientOnly>
      <BitsAurora
        class="pointer-events-none absolute! inset-0"
        :color-stops="['#8b5cf6', '#ec4899', '#f97316']"
        :light-mode="colorMode.value === 'light'"
        :height="0.6"
        :opacity="0.6"
        :speed="0.5"
        :mouse-interaction="false"
      />
    </ClientOnly>
    <div class="relative">
      <i18n-t
        :keypath="greeting"
        tag="h1"
        scope="global"
        class="font-display text-3xl font-semibold text-highlighted sm:text-4xl"
      >
        <template #name>
          <BitsGradientText :colors="['#8b5cf6', '#ec4899', '#f97316']" :animation-speed="6">
            {{ user?.name }}
          </BitsGradientText>
        </template>
      </i18n-t>
      <p class="mt-1 text-sm text-muted">
        {{ summary }}
      </p>
    </div>
  </div>
</template>
