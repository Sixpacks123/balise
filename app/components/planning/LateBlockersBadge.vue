<script setup lang="ts">
defineProps<{ items: { task: string, blocker: string }[], size?: 'sm' | 'md' }>()

const { t } = useI18n()
</script>

<template>
  <UTooltip v-if="items.length">
    <UBadge
      :label="t('roadmap.lateBlockers.label', items.length)"
      icon="i-lucide-link-2-off"
      color="warning"
      variant="soft"
      :size="size"
      class="rounded-full"
    />
    <template #content>
      <ul role="list" class="space-y-0.5">
        <li v-for="item in items" :key="`${item.task}-${item.blocker}`">
          {{ t('roadmap.lateBlockers.item', item) }}
        </li>
      </ul>
    </template>
  </UTooltip>
</template>
