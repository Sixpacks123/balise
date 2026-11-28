<script setup lang="ts">
import { taskStatuses } from '#shared/schemas/tasks'

const props = defineProps<{ byStatus: Overview['byStatus'] }>()

const { t } = useI18n()

const data = computed(() => taskStatuses
  .filter(status => status !== 'done' && status !== 'canceled')
  .map(status => ({ status: statusMeta[status].label, count: props.byStatus.find(row => row.status === status)?.count ?? 0 }))
  .filter(row => row.count > 0))

const open = computed(() => data.value.reduce((sum, row) => sum + row.count, 0))
</script>

<template>
  <UPageCard :title="t('home.status.title')" :description="t('home.status.description')" variant="subtle">
    <p v-if="!open" class="text-sm text-muted">
      {{ t('home.status.empty') }}
    </p>
    <UChart
      v-else
      type="donut"
      :data="data"
      index="status"
      :categories="['count']"
      :height="220"
      :thickness="20"
      :aria-label="t('home.status.aria')"
    >
      <template #center>
        <BitsCounter
          :value="open"
          :font-size="24"
          :font-weight="600"
          class="text-highlighted"
        />
        <span class="text-xs text-muted">{{ t('home.status.open') }}</span>
      </template>
    </UChart>
  </UPageCard>
</template>
