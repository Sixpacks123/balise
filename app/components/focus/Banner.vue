<script setup lang="ts">
const { t } = useI18n()
const { focus } = useFocus()
</script>

<template>
  <UAlert
    v-if="focus"
    icon="i-lucide-crosshair"
    color="primary"
    variant="subtle"
    :title="t('focus.banner', { ref: focus.ref })"
    :description="focus.title"
    :actions="[{ label: t('focus.resume'), to: '/focus', color: 'primary', variant: 'solid' }]"
    orientation="horizontal"
  />
</template>
