<script setup lang="ts">
defineProps<{ refs: string[], size?: 'sm' | 'md' }>()

const { t } = useI18n()
</script>

<template>
  <UTooltip :text="t('planning.blockedRiskHint', { refs: refs.join(', ') })">
    <UBadge
      :label="t('planning.blockedRisk')"
      icon="i-lucide-lock"
      color="warning"
      variant="soft"
      :size="size"
      class="rounded-full"
    />
  </UTooltip>
</template>
