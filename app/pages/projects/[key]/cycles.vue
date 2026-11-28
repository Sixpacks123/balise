<script setup lang="ts">
import type { TaskFilter } from '#shared/schemas/planning'

defineOptions({ inheritAttrs: false })

defineProps<{ project: ProjectItem, planning: { cycles: CycleItem[] } }>()
const emit = defineEmits<{ filter: [filter: TaskFilter] }>()

const { canEdit } = usePermissions()
const createOpen = ref(false)
const reportId = ref<string>()
const reportOpen = computed({
  get: () => !!reportId.value,
  set: (open) => {
    if (!open) reportId.value = undefined
  }
})
const today = new Date().toISOString().slice(0, 10)

function state(cycle: CycleItem) {
  if (cycle.endDate < today) return { label: 'Past', color: 'neutral' as const }
  if (cycle.startDate > today) return { label: 'Upcoming', color: 'info' as const }
  return { label: 'Current', color: 'success' as const }
}
</script>

<template>
  <div class="space-y-4">
    <div v-if="canEdit" class="flex justify-end">
      <UButton
        label="New cycle"
        icon="i-lucide-plus"
        color="neutral"
        variant="outline"
        @click="createOpen = true"
      />
    </div>

    <UEmpty
      v-if="!planning.cycles.length"
      icon="i-lucide-refresh-cw"
      title="No cycle"
      description="Cycles are time boxes, for example two-week sprints. A cycle can be shared by all the projects of the workspace."
    />
    <UPageCard v-else variant="subtle" :ui="{ container: 'p-0 sm:p-0 gap-y-0', wrapper: 'items-stretch' }">
      <ul role="list" class="divide-y divide-default">
        <li v-for="cycle in [...planning.cycles].reverse()" :key="cycle.id" class="flex flex-wrap items-center justify-between gap-3 py-3 px-4 sm:px-6">
          <div class="flex items-center gap-3 text-sm">
            <div>
              <p class="text-highlighted font-medium">
                {{ cycle.name }}
              </p>
              <p class="text-muted">
                {{ cycle.startDate }} → {{ cycle.endDate }}
              </p>
            </div>
            <UBadge :label="state(cycle).label" :color="state(cycle).color" variant="subtle" />
            <UBadge
              v-if="!cycle.projectId"
              label="All projects"
              color="neutral"
              variant="outline"
            />
          </div>
          <div class="flex items-center gap-3">
            <PlanningProgress :progress="cycle.progress" />
            <UButton
              label="Chart"
              icon="i-lucide-chart-line"
              color="neutral"
              variant="ghost"
              @click="reportId = cycle.id"
            />
            <UButton
              label="Tasks"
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
