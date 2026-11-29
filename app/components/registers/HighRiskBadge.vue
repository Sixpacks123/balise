<script setup lang="ts">
defineProps<{ size?: 'sm' | 'md' }>()

const { t } = useI18n()
</script>

<template>
  <UBadge
    :label="t('registers.risks.highRisk')"
    icon="i-lucide-shield-alert"
    color="error"
    variant="soft"
    :size="size"
    class="rounded-full"
  />
</template>
