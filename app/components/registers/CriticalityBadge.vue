<script setup lang="ts">
import type { RiskLevel } from '#shared/schemas/registers'

defineProps<{ level: RiskLevel }>()

const { t } = useI18n()
const colors = { low: 'success', medium: 'warning', high: 'error' } as const
</script>

<template>
  <UBadge
    :label="t(`registers.levels.${level}`)"
    :color="colors[level]"
    icon="i-lucide-gauge"
    variant="soft"
    class="rounded-full"
  />
</template>
