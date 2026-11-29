<script setup lang="ts">
import { retroColumns, type RetroTaskInput } from '#shared/schemas/retros'

defineOptions({ inheritAttrs: false })

const props = defineProps<{ project: ProjectItem }>()

const route = useRoute()
const cycleId = String(route.params.id)
const { t, d } = useI18n()
const { run } = useToastAction()
const { retro, addCard, updateCard, removeCard, vote, setHidden, createTask } = useRetro(cycleId)
const { report } = usePlanningReport('cycle', cycleId)

const editable = computed(() => !!retro.value?.canEdit && !props.project.archivedAt)
const day = (date: string) => d(new Date(`${date}T00:00:00`), { day: 'numeric', month: 'short', year: 'numeric' })
const cardsOf = (column: typeof retroColumns[number]) => retro.value?.cards.filter(card => card.column === column) ?? []
const hidden = computed({
  get: () => retro.value?.hidden ?? false,
  set: value => run(() => setHidden(value))
})

const taskCard = ref<RetroCardItem>()

async function submitTask(input: RetroTaskInput) {
  if (await run(() => createTask(taskCard.value!.id, input))) {
    taskCard.value = undefined
  }
}
</script>

<template>
  <div v-if="retro" class="space-y-6">
    <div class="flex flex-wrap items-center justify-between gap-3">
      <div class="flex items-center gap-3">
        <UButton
          :to="`/projects/${project.key}/cycles`"
          icon="i-lucide-arrow-left"
          color="neutral"
          variant="ghost"
          :aria-label="t('projects.views.cycles')"
        />
        <div>
          <h1 class="font-display text-lg font-semibold text-highlighted">
            {{ t('retro.title', { name: retro.name }) }}
          </h1>
          <p class="text-sm text-muted">
            {{ day(retro.startDate) }} → {{ day(retro.endDate) }}
          </p>
        </div>
      </div>
      <USwitch
        v-model="hidden"
        :label="t('retro.hide')"
        :description="t('retro.hideHelp')"
        :disabled="!editable"
      />
    </div>

    <UPageCard
      v-if="retro.previous"
      :title="t('retro.previous', { name: retro.previous.name })"
      icon="i-lucide-history"
      variant="subtle"
    >
      <ul role="list" class="space-y-2">
        <li v-for="action in retro.previous.actions" :key="action.id" class="flex items-center justify-between gap-3 text-sm">
          <span :class="action.text === null ? 'text-muted' : 'text-highlighted'">{{ action.text ?? t('retro.hiddenCard') }}</span>
          <span v-if="action.taskRef" class="flex shrink-0 items-center gap-2">
            <ULink :to="taskPath(action.taskRef)" class="font-medium">{{ action.taskRef }}</ULink>
            <TasksStatusBadge v-if="action.taskStatus" :status="action.taskStatus" size="sm" />
          </span>
          <span v-else class="shrink-0 text-muted">{{ t('retro.noTask') }}</span>
        </li>
      </ul>
    </UPageCard>

    <div class="grid gap-6 lg:grid-cols-3 xl:grid-cols-[1fr_1fr_1fr_18rem]">
      <RetroColumn
        v-for="column in retroColumns"
        :key="column"
        :column="column"
        :cards="cardsOf(column)"
        :editable="editable"
        :can-manage="retro.canManage"
        :add="text => run(() => addCard({ column, text }))"
        @update="(card, text) => run(() => updateCard(card.id, { text }))"
        @remove="card => run(() => removeCard(card.id))"
        @vote="card => run(() => vote(card.id))"
        @task="card => taskCard = card"
      />

      <aside v-if="report" class="space-y-3 lg:col-span-3 xl:col-span-1">
        <h2 class="font-display text-base font-semibold text-highlighted">
          {{ t('retro.report') }}
        </h2>
        <div class="grid grid-cols-2 gap-3">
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
        </div>
        <PlanningBurnChart :days="report.days" :total="report.total" mode="burndown" />
      </aside>
    </div>

    <RetroTaskModal
      :card="taskCard"
      :project-id="retro.projectId"
      @close="taskCard = undefined"
      @submit="submitTask"
    />
  </div>
</template>
