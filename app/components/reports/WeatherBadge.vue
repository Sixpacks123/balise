<script setup lang="ts">
import type { ReportWeather } from '#shared/schemas/status-reports'

defineProps<{ weather: ReportWeather }>()

const { t } = useI18n()
</script>

<template>
  <UBadge
    :label="`${weatherMeta[weather].emoji} ${t(`reports.weather.${weather}`)}`"
    :color="weatherMeta[weather].color"
    variant="soft"
    class="rounded-full shrink-0"
  />
</template>
