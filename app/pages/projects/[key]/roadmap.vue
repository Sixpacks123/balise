<script setup lang="ts">
import type { DropdownMenuItem } from '@nuxt/ui'
import type { TaskFilter } from '#shared/schemas/planning'
import type { CreateTaskInput } from '#shared/schemas/tasks'

defineOptions({ inheritAttrs: false })

const props = defineProps<{ project: ProjectItem, tasks: TaskItem[], planning: { milestones: MilestoneItem[], releases?: ReleaseItem[] } }>()
const emit = defineEmits<{ filter: [filter: TaskFilter], open: [task: TaskItem], create: [defaults: Partial<CreateTaskInput>] }>()

const { t, locale } = useI18n()
const toast = useToast()
const { canEdit, canManage, isWorkspaceAdmin } = usePermissions()
const createKind = ref<'milestone' | 'release'>()
const createOpen = computed({
  get: () => !!createKind.value,
  set: (open) => {
    if (!open) createKind.value = undefined
  }
})

const { roadmapUrl } = useExports()
const exportItems = computed<DropdownMenuItem[]>(() => [
  { label: 'Markdown', icon: 'i-lucide-file-text', to: roadmapUrl(props.project.id, 'md'), external: true, download: '' },
  { label: 'Word', icon: 'i-lucide-file-type', to: roadmapUrl(props.project.id, 'docx'), external: true, download: '' }
])

const today = localDay()

type Entry = RoadmapEntry

const view = ref<'summary' | 'months'>('summary')
const views = computed(() => [
  { label: t('roadmap.views.summary'), icon: 'i-lucide-layout-dashboard', value: 'summary' },
  { label: t('roadmap.views.months'), icon: 'i-lucide-calendar-range', value: 'months' }
])

const entries = computed(() => roadmapEntries(props.planning.milestones, props.planning.releases ?? []))

const { risks } = useRisks(() => props.project.id)
/** Milestones and releases with an open high risk. */
const riskyIds = computed(() => new Set(risks.value
  .filter(risk => risk.status === 'open' && risk.criticality === 'high')
  .flatMap(risk => [risk.milestoneId, risk.releaseId])))

const months = computed(() => {
  const groups = new Map<string, Entry[]>()
  for (const entry of entries.value) {
    const month = entry.date
      ? new Date(`${entry.date}T00:00:00`).toLocaleDateString(locale.value, { month: 'long', year: 'numeric' })
      : t('planning.noDate')
    groups.set(month, [...(groups.get(month) ?? []), entry])
  }
  return [...groups.entries()]
})

const { update, publishRelease } = usePlanning(() => props.project.id)

const publishing = ref<ReleaseItem>()
const publishOpen = computed({
  get: () => !!publishing.value,
  set: (open) => {
    if (!open) publishing.value = undefined
  }
})
const publishBusy = ref(false)

async function onPublish() {
  publishBusy.value = true
  try {
    await publishRelease(publishing.value!.id)
    publishing.value = undefined
  } catch (error) {
    toast.add({ title: errorMessage(error), color: 'error' })
  }
  publishBusy.value = false
}

function toggle(entry: Entry) {
  return entry.kind === 'milestone'
    ? update('milestone', entry.item.id, { closed: !entry.done })
    : update('release', entry.item.id, { released: !entry.done })
}

/** What the share modal links to: the whole roadmap, or one release. */
const sharing = ref<{ release?: ReleaseItem }>()
const shareOpen = computed({
  get: () => !!sharing.value,
  set: (open) => {
    if (!open) sharing.value = undefined
  }
})

const notesRelease = ref<ReleaseItem>()
const notesOpen = computed({
  get: () => !!notesRelease.value,
  set: (open) => {
    if (!open) notesRelease.value = undefined
  }
})

const expanded = ref<string[]>([])
const reportId = ref<string>()
const reportOpen = computed({
  get: () => !!reportId.value,
  set: (open) => {
    if (!open) reportId.value = undefined
  }
})

function toggleTasks(id: string) {
  expanded.value = expanded.value.includes(id) ? expanded.value.filter(other => other !== id) : [...expanded.value, id]
}

function entryTasks(entry: Entry) {
  return props.tasks.filter(task => entry.kind === 'milestone' ? task.milestoneId === entry.item.id : task.releaseIds.includes(entry.item.id))
}

function addTask(entry: Entry) {
  emit('create', entry.kind === 'milestone' ? { milestoneId: entry.item.id } : { releaseIds: [entry.item.id] })
}

function show(entry: Entry) {
  emit('filter', entry.kind === 'milestone' ? { milestoneId: entry.item.id } : { releaseId: entry.item.id })
}

async function select(entry: Entry) {
  view.value = 'months'
  if (!expanded.value.includes(entry.item.id)) {
    toggleTasks(entry.item.id)
  }
  await nextTick()
  document.getElementById(`roadmap-${entry.item.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })
}
</script>

<template>
  <div class="space-y-6">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <UTabs
        v-model="view"
        :items="views"
        :content="false"
        size="sm"
        class="w-auto"
      />
      <div class="flex gap-1.5">
        <UButton
          v-if="isWorkspaceAdmin"
          :label="t('sharing.share')"
          icon="i-lucide-share-2"
          color="neutral"
          variant="outline"
          @click="sharing = {}"
        />
        <UDropdownMenu :items="exportItems" :content="{ align: 'end' }">
          <UButton
            :label="t('common.export')"
            icon="i-lucide-download"
            color="neutral"
            variant="outline"
            trailing-icon="i-lucide-chevron-down"
          />
        </UDropdownMenu>
        <UButton
          v-if="canEdit"
          :label="t('planning.newMilestone')"
          icon="i-lucide-plus"
          @click="createKind = 'milestone'"
        />
      </div>
    </div>

    <UEmpty
      v-if="!entries.length"
      icon="i-lucide-milestone"
      :title="t('planning.roadmapEmpty')"
      :description="t('planning.roadmapEmptyDescription')"
    />

    <PlanningRoadmapSummary
      v-else-if="view === 'summary'"
      :entries="entries"
      :risky-ids="riskyIds"
      @select="select"
    />

    <section v-for="[month, monthEntries] in view === 'months' ? months : []" :key="month" class="space-y-2">
      <h2 class="font-display text-base font-semibold text-highlighted capitalize">
        {{ month }}
      </h2>
      <UPageCard variant="subtle" :ui="{ container: 'p-0 sm:p-0 gap-y-0', wrapper: 'items-stretch' }">
        <ul role="list" class="divide-y divide-default">
          <li
            v-for="entry in monthEntries"
            :id="`roadmap-${entry.item.id}`"
            :key="entry.item.id"
            class="py-3 px-4 sm:px-6"
          >
            <div class="flex flex-wrap items-center justify-between gap-3">
              <div class="flex items-center gap-3 min-w-0">
                <UButton
                  :icon="expanded.includes(entry.item.id) ? 'i-lucide-chevron-down' : 'i-lucide-chevron-right'"
                  color="neutral"
                  variant="ghost"
                  size="xs"
                  :aria-label="expanded.includes(entry.item.id) ? t('planning.hideTasks') : t('planning.showTasks')"
                  @click="toggleTasks(entry.item.id)"
                />
                <UAvatar
                  :icon="roadmapKindMeta[entry.kind].icon"
                  :color="entry.done ? 'success' : roadmapKindMeta[entry.kind].color"
                  size="md"
                />
                <div class="text-sm min-w-0">
                  <p class="text-highlighted font-medium truncate">
                    {{ entry.item.name }}
                  </p>
                  <p class="text-muted truncate">
                    {{ t(`roadmap.kind.${entry.kind}`) }} · {{ entry.date ? shortDate(entry.date, locale) : t('planning.noTargetDate') }}
                    <template v-if="entry.item.description">
                      · {{ entry.item.description }}
                    </template>
                  </p>
                </div>
                <RegistersHighRiskBadge v-if="!entry.done && riskyIds.has(entry.item.id)" />
                <UBadge
                  v-if="entry.done"
                  :label="entry.kind === 'milestone' ? t('planning.closed') : t('planning.released')"
                  :icon="entry.kind === 'milestone' ? 'i-lucide-flag' : 'i-lucide-party-popper'"
                  color="success"
                  variant="soft"
                  class="rounded-full"
                />
                <UBadge
                  v-else-if="entry.date && entry.date < today"
                  :label="t('planning.late')"
                  icon="i-lucide-clock-alert"
                  color="warning"
                  variant="soft"
                  class="rounded-full"
                />
                <UBadge
                  v-else-if="entry.item.health"
                  :label="t(`planning.health.${entry.item.health}`)"
                  :icon="healthMeta[entry.item.health].icon"
                  :color="healthMeta[entry.item.health].color"
                  variant="subtle"
                />
              </div>
              <div class="flex items-center gap-3">
                <PlanningProgress :progress="entry.item.progress" />
                <UButton
                  v-if="entry.kind === 'milestone'"
                  :label="t('planning.chart')"
                  icon="i-lucide-chart-line"
                  color="neutral"
                  variant="ghost"
                  @click="reportId = entry.item.id"
                />
                <UButton
                  :label="t('nav.tasks')"
                  icon="i-lucide-list-checks"
                  color="neutral"
                  variant="ghost"
                  @click="show(entry)"
                />
                <template v-if="entry.kind === 'release'">
                  <UButton
                    :label="t('releaseNotes.open')"
                    icon="i-lucide-scroll-text"
                    color="neutral"
                    variant="ghost"
                    @click="notesRelease = entry.item"
                  />
                  <UButton
                    v-if="isWorkspaceAdmin"
                    :label="t('sharing.share')"
                    icon="i-lucide-share-2"
                    color="neutral"
                    variant="ghost"
                    @click="sharing = { release: entry.item }"
                  />
                  <UButton
                    v-if="entry.item.gitlabUrl"
                    :to="entry.item.gitlabUrl"
                    target="_blank"
                    :label="t('roadmap.gitlabRelease.open')"
                    icon="i-lucide-gitlab"
                    color="neutral"
                    variant="ghost"
                  />
                  <UButton
                    v-else-if="canManage && entry.item.gitlabPublishable"
                    :label="t('roadmap.gitlabRelease.publish')"
                    icon="i-lucide-gitlab"
                    color="neutral"
                    variant="outline"
                    @click="publishing = entry.item"
                  />
                </template>
                <UButton
                  v-if="canEdit"
                  :label="entry.done ? t('planning.reopen') : (entry.kind === 'milestone' ? t('planning.close') : t('planning.markReleased'))"
                  :icon="entry.done ? 'i-lucide-rotate-ccw' : (entry.kind === 'milestone' ? 'i-lucide-flag' : 'i-lucide-rocket')"
                  color="neutral"
                  variant="outline"
                  @click="toggle(entry)"
                />
              </div>
            </div>
            <ul v-if="expanded.includes(entry.item.id)" role="list" class="mt-2 ms-9 space-y-1">
              <li v-for="task in entryTasks(entry)" :key="task.id">
                <button type="button" class="flex w-full items-center gap-2 rounded-md px-2 py-1 text-sm text-start hover:bg-elevated" @click="emit('open', task)">
                  <UIcon :name="statusMeta[task.status].icon" class="size-4 shrink-0" :class="statusMeta[task.status].iconClass" />
                  <span class="text-muted shrink-0">{{ task.ref }}</span>
                  <span class="truncate">{{ task.title }}</span>
                </button>
              </li>
              <li v-if="!entryTasks(entry).length" class="px-2 py-1 text-sm text-muted">
                {{ t('planning.noTasks') }}
              </li>
              <li v-if="canEdit && !project.archivedAt">
                <UButton
                  :label="t('planning.addTask')"
                  icon="i-lucide-plus"
                  color="neutral"
                  variant="ghost"
                  size="sm"
                  @click="addTask(entry)"
                />
              </li>
            </ul>
          </li>
        </ul>
      </UPageCard>
    </section>

    <UModal v-model:open="publishOpen" :title="t('roadmap.gitlabRelease.confirmTitle', { name: publishing?.name ?? '' })" :description="t('roadmap.gitlabRelease.confirmDescription')">
      <template #footer>
        <div class="flex w-full justify-end gap-2">
          <UButton
            :label="t('common.cancel')"
            color="neutral"
            variant="ghost"
            @click="publishOpen = false"
          />
          <UButton
            :label="t('roadmap.gitlabRelease.publish')"
            icon="i-lucide-gitlab"
            :loading="publishBusy"
            @click="onPublish"
          />
        </div>
      </template>
    </UModal>

    <PlanningReleaseNotesModal
      v-if="notesRelease"
      :key="notesRelease.id"
      v-model:open="notesOpen"
      :release="notesRelease"
      :project-id="project.id"
    />
    <SharingCreateModal
      v-if="sharing"
      v-model:open="shareOpen"
      :project-id="project.id"
      :release="sharing.release"
    />
    <PlanningReportSlideover
      v-if="reportId"
      :id="reportId"
      :key="reportId"
      v-model:open="reportOpen"
      kind="milestone"
    />
    <PlanningCreateModal
      v-if="createKind"
      :key="createKind"
      v-model:open="createOpen"
      :kind="createKind"
      :project-id="project.id"
      :no-release="!planning.releases"
    />
  </div>
</template>
