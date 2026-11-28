<script setup lang="ts">
const props = defineProps<{ kind: 'cycle' | 'milestone', id: string }>()
const open = defineModel<boolean>('open', { default: false })

const { report } = usePlanningReport(props.kind, props.id)
const { t } = useI18n()
const mode = ref<'burnup' | 'burndown'>('burnup')
const modes = computed(() => [{ label: t('planning.burnup'), value: 'burnup' }, { label: t('planning.burndown'), value: 'burndown' }])
</script>

<template>
  <USlideover v-model:open="open" :title="report?.name ?? t('planning.progress')" :description="report ? t('planning.reportSummary', { start: report.startDate, end: report.endDate, done: report.done, total: report.total }) : undefined">
    <template #body>
      <div v-if="report" class="space-y-6">
        <section class="space-y-3">
          <UTabs
            v-model="mode"
            :items="modes"
            :content="false"
            size="sm"
          />
          <PlanningBurnChart :days="report.days" :mode="mode" />
          <p class="text-xs text-muted">
            {{ t('planning.chartHelp') }}
          </p>
        </section>

        <section class="space-y-3">
          <h3 class="text-sm font-medium text-highlighted">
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
