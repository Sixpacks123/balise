<script setup lang="ts">
import type { TaskFilter } from '#shared/schemas/planning'

defineOptions({ inheritAttrs: false })

defineProps<{ project: ProjectItem, planning: { cycles: CycleItem[] } }>()
const emit = defineEmits<{ filter: [filter: TaskFilter] }>()

const { canEdit } = usePermissions()
const { t } = useI18n()
const createOpen = ref(false)
const reportId = ref<string>()
const reportOpen = computed({
  get: () => !!reportId.value,
  set: (open) => {
    if (!open) reportId.value = undefined
  }
})
const today = localDay()
const { docsAction } = useDocs()
const emptyActions = computed(() => [
  ...(canEdit.value ? [{ label: t('planning.newCycle'), icon: 'i-lucide-plus', onClick: () => { createOpen.value = true } }] : []),
  docsAction('/utilisation/planification')
])

function state(cycle: CycleItem) {
  if (cycle.endDate < today) return { label: t('planning.past'), color: 'neutral' as const, icon: 'i-lucide-history' }
  if (cycle.startDate > today) return { label: t('planning.upcoming'), color: 'info' as const, icon: 'i-lucide-calendar-clock' }
  return { label: t('planning.current'), color: 'success' as const, icon: 'i-lucide-play' }
}
</script>

<template>
  <div class="space-y-4">
    <div v-if="canEdit && planning.cycles.length" class="flex justify-end">
      <UButton
        :label="t('planning.newCycle')"
        icon="i-lucide-plus"
        color="neutral"
        variant="outline"
        @click="createOpen = true"
      />
    </div>

    <UEmpty
      v-if="!planning.cycles.length"
      icon="i-lucide-refresh-cw"
      :title="t('tasks.noCycle')"
      :description="t(canEdit ? 'planning.cyclesEmptyDescription' : 'planning.cyclesEmptyAsk')"
      :actions="emptyActions"
    />
    <UPageCard v-else variant="subtle" :ui="{ container: 'p-0 sm:p-0 gap-y-0', wrapper: 'items-stretch' }">
      <ul role="list" class="divide-y divide-default">
        <li v-for="cycle in [...planning.cycles].reverse()" :key="cycle.id" class="flex flex-wrap items-center justify-between gap-3 py-3 px-4 sm:px-6">
          <div class="flex items-center gap-3 text-sm">
            <UAvatar icon="i-lucide-refresh-cw" :color="state(cycle).color" size="md" />
            <div>
              <p class="text-highlighted font-medium">
                {{ cycle.name }}
              </p>
              <p class="text-muted">
                {{ cycle.startDate }} → {{ cycle.endDate }}
              </p>
            </div>
            <UBadge
              :label="state(cycle).label"
              :icon="state(cycle).icon"
              :color="state(cycle).color"
              variant="soft"
              class="rounded-full"
            />
            <UBadge
              v-if="!cycle.projectId"
              :label="t('planning.allProjects')"
              icon="i-lucide-layers"
              color="neutral"
              variant="outline"
              class="rounded-full"
            />
          </div>
          <div class="flex items-center gap-3">
            <PlanningProgress :progress="cycle.progress" />
            <UButton
              :label="t('planning.chart')"
              icon="i-lucide-chart-line"
              color="neutral"
              variant="ghost"
              @click="reportId = cycle.id"
            />
            <UButton
              :label="t('nav.tasks')"
              icon="i-lucide-list-checks"
              color="neutral"
              variant="ghost"
              @click="emit('filter', { cycleId: cycle.id })"
            />
          </div>
        </li>
      </ul>
    </UPageCard>

    <PlanningCreateModal v-model:open="createOpen" kind="cycle" :project-id="project.id" />
    <PlanningReportSlideover
      v-if="reportId"
      :id="reportId"
      :key="reportId"
      v-model:open="reportOpen"
      kind="cycle"
    />
  </div>
</template>
