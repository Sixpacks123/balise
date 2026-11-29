<script setup lang="ts">
const props = defineProps<{ entries: RoadmapEntry[], riskyIds?: Set<string | null>, lateBlockers?: Map<string, { task: string, blocker: string }[]> }>()
const emit = defineEmits<{ select: [entry: RoadmapEntry] }>()

const { t, locale } = useI18n()
const today = localDay()

const columns = computed(() => ([
  { horizon: 'now', icon: 'i-lucide-zap', color: 'text-primary' },
  { horizon: 'next', icon: 'i-lucide-calendar-clock', color: 'text-accent' },
  { horizon: 'later', icon: 'i-lucide-telescope', color: 'text-pop' },
  { horizon: 'done', icon: 'i-lucide-circle-check-big', color: 'text-success' }
] as const).map(column => ({
  ...column,
  entries: props.entries.filter(entry => entry.item.horizon === column.horizon)
})))
</script>

<template>
  <div class="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
    <section v-for="column in columns" :key="column.horizon" class="space-y-3 rounded-xl bg-elevated/40 p-3">
      <header class="space-y-0.5 px-1">
        <h2 class="flex items-center gap-2 font-display text-lg font-semibold text-highlighted">
          <UIcon :name="column.icon" class="size-5 shrink-0" :class="column.color" />
          {{ t(`roadmap.summary.${column.horizon}.title`) }}
          <span class="text-sm font-normal text-muted">{{ column.entries.length }}</span>
        </h2>
        <p class="text-xs text-muted">
          {{ t(`roadmap.summary.${column.horizon}.hint`) }}
        </p>
      </header>

      <p v-if="!column.entries.length" class="px-1 py-4 text-center text-sm text-dimmed">
        {{ t('roadmap.summary.empty') }}
      </p>
      <ul v-else role="list" class="space-y-2">
        <li v-for="entry in column.entries" :key="entry.item.id">
          <button
            type="button"
            class="w-full space-y-2.5 rounded-lg border border-default bg-default p-3 text-start transition hover:border-primary/50 hover:shadow-sm"
            @click="emit('select', entry)"
          >
            <span class="flex items-start gap-2">
              <UIcon :name="roadmapKindMeta[entry.kind].icon" class="mt-0.5 size-4 shrink-0" :class="roadmapKindMeta[entry.kind].iconClass" />
              <span class="min-w-0 flex-1">
                <span class="block truncate text-sm font-medium text-highlighted">{{ entry.item.name }}</span>
                <span class="block truncate text-xs text-muted">
                  {{ t(`roadmap.kind.${entry.kind}`) }} · {{ entry.date ? shortDate(entry.date, locale) : t('planning.noTargetDate') }}
                </span>
              </span>
            </span>
            <span class="flex flex-wrap items-center gap-1.5">
              <RegistersHighRiskBadge v-if="!entry.done && riskyIds?.has(entry.item.id)" size="sm" />
              <PlanningLateBlockersBadge :items="lateBlockers?.get(entry.item.id) ?? []" size="sm" />
              <UBadge
                v-if="!entry.done && entry.date && entry.date < today"
                :label="t('planning.late')"
                icon="i-lucide-clock-alert"
                color="warning"
                variant="soft"
                size="sm"
              />
              <UBadge
                v-else-if="entry.item.health"
                :label="t(`planning.health.${entry.item.health}`)"
                :icon="healthMeta[entry.item.health].icon"
                :color="healthMeta[entry.item.health].color"
                variant="soft"
                size="sm"
              />
            </span>
            <PlanningProgress :progress="entry.item.progress" />
          </button>
        </li>
      </ul>
    </section>
  </div>
</template>
