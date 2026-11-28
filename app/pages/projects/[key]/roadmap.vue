<script setup lang="ts">
import type { TaskFilter } from '#shared/schemas/planning'

defineOptions({ inheritAttrs: false })

const props = defineProps<{ project: ProjectItem, planning: { milestones: MilestoneItem[], releases: ReleaseItem[] } }>()
const emit = defineEmits<{ filter: [filter: TaskFilter] }>()

const { current } = useWorkspaces()
const canEdit = computed(() => current.value?.role !== 'viewer')
const createKind = ref<'milestone' | 'release'>()
const createOpen = computed({
  get: () => !!createKind.value,
  set: (open) => {
    if (!open) createKind.value = undefined
  }
})

const today = new Date().toISOString().slice(0, 10)

type Entry
  = | { kind: 'milestone', item: MilestoneItem, date: string | null, done: boolean }
    | { kind: 'release', item: ReleaseItem, date: string | null, done: boolean }

const months = computed(() => {
  const entries: Entry[] = [
    ...props.planning.milestones.map(item => ({ kind: 'milestone' as const, item, date: item.targetDate, done: !!item.closedAt })),
    ...props.planning.releases.map(item => ({ kind: 'release' as const, item, date: item.targetDate, done: !!item.releasedAt }))
  ].sort((a, b) => (a.date ?? '9999').localeCompare(b.date ?? '9999'))
  const groups = new Map<string, Entry[]>()
  for (const entry of entries) {
    const month = entry.date
      ? new Date(`${entry.date}T00:00:00`).toLocaleDateString(undefined, { month: 'long', year: 'numeric' })
      : 'No date'
    groups.set(month, [...(groups.get(month) ?? []), entry])
  }
  return [...groups.entries()]
})

async function toggle(entry: Entry) {
  const url = entry.kind === 'milestone' ? 'milestones' : 'releases'
  const body = entry.kind === 'milestone' ? { closed: !entry.done } : { released: !entry.done }
  await $fetch(`/api/workspaces/${current.value?.id}/${url}/${entry.item.id}`, { method: 'PATCH', body })
}

function show(entry: Entry) {
  emit('filter', entry.kind === 'milestone' ? { milestoneId: entry.item.id } : { releaseId: entry.item.id })
}
</script>

<template>
  <div class="space-y-6">
    <div v-if="canEdit" class="flex justify-end gap-1.5">
      <UButton
        label="New milestone"
        icon="i-lucide-milestone"
        color="neutral"
        variant="outline"
        @click="createKind = 'milestone'"
      />
      <UButton
        label="New release"
        icon="i-lucide-package"
        color="neutral"
        variant="outline"
        @click="createKind = 'release'"
      />
    </div>

    <UEmpty
      v-if="!months.length"
      icon="i-lucide-milestone"
      title="Nothing planned"
      description="Add milestones and releases to see the roadmap."
    />

    <section v-for="[month, entries] in months" :key="month" class="space-y-2">
      <h2 class="text-sm font-medium text-muted capitalize">
        {{ month }}
      </h2>
      <UPageCard variant="subtle" :ui="{ container: 'p-0 sm:p-0 gap-y-0', wrapper: 'items-stretch' }">
        <ul role="list" class="divide-y divide-default">
          <li v-for="entry in entries" :key="entry.item.id" class="flex flex-wrap items-center justify-between gap-3 py-3 px-4 sm:px-6">
            <div class="flex items-center gap-3 min-w-0">
              <UIcon :name="entry.kind === 'milestone' ? 'i-lucide-milestone' : 'i-lucide-package'" class="size-5 text-muted shrink-0" />
              <div class="text-sm min-w-0">
                <p class="text-highlighted font-medium truncate">
                  {{ entry.item.name }}
                </p>
                <p class="text-muted truncate">
                  {{ entry.date ?? 'No target date' }}
                  <template v-if="entry.item.description">
                    · {{ entry.item.description }}
                  </template>
                </p>
              </div>
              <UBadge
                v-if="entry.done"
                :label="entry.kind === 'milestone' ? 'Closed' : 'Released'"
                color="success"
                variant="subtle"
              />
              <UBadge
                v-else-if="entry.date && entry.date < today"
                label="Late"
                color="warning"
                variant="subtle"
              />
            </div>
            <div class="flex items-center gap-3">
              <PlanningProgress :progress="entry.item.progress" />
              <UButton
                label="Tasks"
                color="neutral"
                variant="ghost"
                @click="show(entry)"
              />
              <UButton
                v-if="canEdit"
                :label="entry.done ? 'Reopen' : (entry.kind === 'milestone' ? 'Close' : 'Mark released')"
                color="neutral"
                variant="outline"
                @click="toggle(entry)"
              />
            </div>
          </li>
        </ul>
      </UPageCard>
    </section>

    <PlanningCreateModal
      v-if="createKind"
      :key="createKind"
      v-model:open="createOpen"
      :kind="createKind"
      :project-id="project.id"
    />
  </div>
</template>
