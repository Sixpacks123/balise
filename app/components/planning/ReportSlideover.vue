<script setup lang="ts">
const props = defineProps<{ kind: 'cycle' | 'milestone', id: string }>()
const open = defineModel<boolean>('open', { default: false })

const { report } = usePlanningReport(props.kind, props.id)
const mode = ref<'burnup' | 'burndown'>('burnup')
const modes = [{ label: 'Burnup', value: 'burnup' }, { label: 'Burndown', value: 'burndown' }]
</script>

<template>
  <USlideover v-model:open="open" :title="report?.name ?? 'Progress'" :description="report ? `${report.startDate} → ${report.endDate} · ${report.done}/${report.total} done` : undefined">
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
            In tasks, canceled excluded. A task counts from the day it was created, and as done from the day it was last marked done.
          </p>
        </section>

        <section class="space-y-3">
          <h3 class="text-sm font-medium text-highlighted">
            Load per person
          </h3>
          <p v-if="!report.load.length" class="text-sm text-muted">
            No task yet.
          </p>
          <ul v-else role="list" class="space-y-3">
            <li v-for="person in report.load" :key="person.assigneeId ?? 'none'" class="space-y-1">
              <span class="flex items-center justify-between text-sm">
                <span class="text-highlighted truncate">{{ person.name ?? 'Unassigned' }}</span>
                <span class="text-muted shrink-0">{{ person.open }} open · {{ person.done }} done</span>
              </span>
              <UProgress :model-value="person.done" :max="Math.max(person.open + person.done, 1)" size="sm" />
            </li>
          </ul>
        </section>
      </div>
    </template>
  </USlideover>
</template>
