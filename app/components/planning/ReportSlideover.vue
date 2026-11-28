<script setup lang="ts">
const props = defineProps<{ kind: 'cycle' | 'milestone', id: string }>()
const open = defineModel<boolean>('open', { default: false })

const { report } = usePlanningReport(props.kind, props.id)
const { t } = useI18n()
const mode = ref<'burnup' | 'burndown'>('burndown')
const modes = computed(() => [
  { label: t('planning.burndown'), icon: 'i-lucide-trending-down', value: 'burndown' },
  { label: t('planning.burnup'), icon: 'i-lucide-trending-up', value: 'burnup' }
])

const pace = computed(() => {
  const behind = report.value?.behind
  if (behind === null || behind === undefined || report.value?.done === report.value?.total) {
    return null
  }
  if (behind > 0) {
    return { label: t('planning.pace.behind', behind), icon: 'i-lucide-snail', color: 'text-warning' }
  }
  return behind < 0
    ? { label: t('planning.pace.ahead', -behind), icon: 'i-lucide-rabbit', color: 'text-success' }
    : { label: t('planning.pace.onTrack'), icon: 'i-lucide-circle-check', color: 'text-success' }
})
</script>

<template>
  <USlideover v-model:open="open" :title="report?.name ?? t('planning.progress')" :description="report ? t('planning.reportDates', { start: report.startDate, end: report.endDate }) : undefined">
    <template #body>
      <div v-if="report" class="space-y-6">
        <section class="grid grid-cols-3 gap-3">
          <div class="rounded-lg bg-elevated/50 p-3">
            <p class="text-xs text-muted">
              {{ t('planning.chartDone') }}
            </p>
            <p class="font-display text-2xl font-semibold text-highlighted">
              {{ report.done }}<span class="text-base text-muted">/{{ report.total }}</span>
            </p>
          </div>
          <div class="rounded-lg bg-elevated/50 p-3">
            <p class="text-xs text-muted">
              {{ t('planning.chartRemaining') }}
            </p>
            <p class="font-display text-2xl font-semibold text-highlighted">
              {{ report.total - report.done }}
            </p>
          </div>
          <div class="rounded-lg bg-elevated/50 p-3">
            <p class="text-xs text-muted">
              {{ t('planning.pace.title') }}
            </p>
            <p v-if="pace" class="flex items-center gap-1.5 pt-1.5 text-sm font-medium" :class="pace.color">
              <UIcon :name="pace.icon" class="size-4 shrink-0" />
              {{ pace.label }}
            </p>
            <p v-else class="pt-1.5 text-sm text-muted">
              {{ report.total && report.done === report.total ? t('planning.pace.finished') : '–' }}
            </p>
          </div>
        </section>

        <section class="space-y-3">
          <UTabs
            v-model="mode"
            :items="modes"
            :content="false"
            size="sm"
          />
          <p class="text-sm text-toned">
            {{ t(`planning.chartExplain.${mode}`) }}
          </p>
          <PlanningBurnChart :days="report.days" :total="report.total" :mode="mode" />
          <p class="text-xs text-muted">
            {{ t('planning.chartHelp') }}
          </p>
        </section>

        <section class="space-y-3">
          <h3 class="font-display text-base font-semibold text-highlighted">
            {{ t('planning.load') }}
          </h3>
          <p v-if="!report.load.length" class="text-sm text-muted">
            {{ t('planning.noTasks') }}
          </p>
          <ul v-else role="list" class="space-y-3">
            <li v-for="person in report.load" :key="person.assigneeId ?? 'none'" class="space-y-1">
              <span class="flex items-center justify-between text-sm">
                <span class="text-highlighted truncate">{{ person.name ?? t('tasks.unassigned') }}</span>
                <span class="text-muted shrink-0">{{ t('planning.personLoad', { open: person.open, done: person.done }) }}</span>
              </span>
              <UProgress :model-value="person.done" :max="Math.max(person.open + person.done, 1)" size="sm" />
            </li>
          </ul>
        </section>
      </div>
    </template>
  </USlideover>
</template>
