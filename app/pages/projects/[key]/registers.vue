<script setup lang="ts">
import { h, resolveComponent } from 'vue'
import type { TableColumn } from '@nuxt/ui'
import { hasModule } from '#shared/schemas/projects'
import { riskLevels, type UpdateDecisionInput, type UpdateRiskInput } from '#shared/schemas/registers'

defineOptions({ inheritAttrs: false })

const props = defineProps<{ project: ProjectItem, tasks: TaskItem[] }>()

const { t, d } = useI18n()
const toast = useToast()
const { run } = useToastAction()
const route = useRoute()
const router = useRouter()
const { canEdit } = usePermissions()
const { members } = useMembers()
const { milestones, releases } = usePlanning(() => props.project.id)
const { risks, create: createRisk, update: updateRisk, remove: removeRisk, createTask } = useRisks(() => props.project.id)
const { decisions, create: createDecision, update: updateDecision, remove: removeDecision } = useDecisions(() => props.project.id)

const UBadge = resolveComponent('UBadge')
const ULink = resolveComponent('ULink')
const TasksAssignee = resolveComponent('TasksAssignee')
const TasksDueDate = resolveComponent('TasksDueDate')
const RegistersCriticalityBadge = resolveComponent('RegistersCriticalityBadge')
const TableSortHeader = resolveComponent('TableSortHeader')

const tab = computed({
  get: () => route.query.tab === 'decisions' ? 'decisions' : 'risks',
  set: value => router.replace({ query: { ...route.query, tab: value === 'risks' ? undefined : value } })
})
const tabs = computed(() => [
  { label: t('registers.risks.title'), icon: 'i-lucide-shield-alert', value: 'risks' },
  { label: t('registers.decisions.title'), icon: 'i-lucide-gavel', value: 'decisions' }
])

const memberName = (id: string | null) => members.value.find(member => member.userId === id)?.name
const planName = (risk: RiskItem) => milestones.value.find(item => item.id === risk.milestoneId)?.name ?? releases.value.find(item => item.id === risk.releaseId)?.name
const showReleases = computed(() => hasModule(props.project, 'releases'))

const riskStatusColors = { open: 'warning', mitigated: 'success', occurred: 'error', closed: 'neutral' } as const
const decisionStatusColors = { proposed: 'info', accepted: 'success', superseded: 'neutral' } as const

function sortable(label: string): TableColumn<RiskItem>['header'] {
  return ({ column }) => h(TableSortHeader, { column, label })
}
const riskSorting = ref([{ id: 'criticality', desc: true }])

const riskColumns = computed<TableColumn<RiskItem>[]>(() => [
  {
    id: 'criticality',
    accessorFn: risk => riskLevels.indexOf(risk.criticality),
    header: sortable(t('registers.risks.criticality')),
    cell: ({ row }) => h(RegistersCriticalityBadge, { level: row.original.criticality })
  },
  { accessorKey: 'title', header: sortable(t('registers.fields.title')), cell: ({ row }) => h('span', { class: 'text-highlighted font-medium' }, row.original.title) },
  {
    accessorKey: 'status',
    header: sortable(t('registers.fields.status')),
    cell: ({ row }) => h(UBadge, { label: t(`registers.risks.status.${row.original.status}`), color: riskStatusColors[row.original.status], variant: 'subtle', class: 'rounded-full' })
  },
  {
    id: 'owner',
    header: t('registers.risks.owner'),
    cell: ({ row }) => {
      const name = memberName(row.original.ownerId)
      return name && h(TasksAssignee, { name })
    }
  },
  {
    accessorKey: 'reviewDate',
    header: sortable(t('registers.risks.reviewDate')),
    sortUndefined: 'last',
    cell: ({ row }) => row.original.reviewDate && h(TasksDueDate, { date: row.original.reviewDate, done: row.original.status !== 'open' })
  },
  { id: 'plan', header: t('registers.risks.plan'), cell: ({ row }) => h('span', { class: 'text-muted' }, planName(row.original)) },
  {
    id: 'task',
    header: t('registers.risks.mitigationTask'),
    cell: ({ row }) => row.original.mitigationTaskRef && h(ULink, { to: taskPath(row.original.mitigationTaskRef), onClick: (event: Event) => event.stopPropagation() }, () => row.original.mitigationTaskRef)
  }
])

const decisionColumns = computed<TableColumn<DecisionItem>[]>(() => [
  {
    accessorKey: 'decidedOn',
    header: t('registers.decisions.decidedOn'),
    cell: ({ row }) => row.original.decidedOn && h('span', { class: 'text-muted' }, d(new Date(`${row.original.decidedOn}T00:00:00`), { day: 'numeric', month: 'short', year: 'numeric' }))
  },
  { accessorKey: 'title', header: t('registers.fields.title'), cell: ({ row }) => h('span', { class: 'text-highlighted font-medium' }, row.original.title) },
  {
    accessorKey: 'status',
    header: t('registers.fields.status'),
    cell: ({ row }) => h(UBadge, { label: t(`registers.decisions.status.${row.original.status}`), color: decisionStatusColors[row.original.status], variant: 'subtle', class: 'rounded-full' })
  },
  {
    id: 'decider',
    header: t('registers.decisions.decider'),
    cell: ({ row }) => {
      const name = memberName(row.original.deciderId)
      return name && h(TasksAssignee, { name })
    }
  },
  { id: 'tasks', header: t('registers.decisions.tasks'), cell: ({ row }) => h('span', { class: 'text-muted' }, row.original.tasks.map(task => task.ref).join(', ')) }
])

const riskOpen = ref(false)
const openRisk = ref<RiskItem | null>(null)
const decisionOpen = ref(false)
const openDecision = ref<DecisionItem | null>(null)

function showRisk(risk: RiskItem | null) {
  openRisk.value = risk
  riskOpen.value = true
}

function showDecision(decision: DecisionItem | null) {
  openDecision.value = decision
  decisionOpen.value = true
}

watch(risks, value => openRisk.value &&= value.find(risk => risk.id === openRisk.value!.id) ?? null)
watch(decisions, value => openDecision.value &&= value.find(decision => decision.id === openDecision.value!.id) ?? null)

async function saveRisk(input: Required<UpdateRiskInput>) {
  const risk = openRisk.value
  if (await run(() => risk ? updateRisk(risk.id, input) : createRisk(input))) {
    riskOpen.value = false
  }
}

async function deleteRisk() {
  if (openRisk.value && await run(() => removeRisk(openRisk.value!.id))) {
    riskOpen.value = false
  }
}

async function riskTask() {
  const risk = openRisk.value
  await run(async () => {
    const updated = risk && await createTask(risk.id)
    if (updated?.mitigationTaskRef) {
      toast.add({ title: t('common.taskCreated', { ref: updated.mitigationTaskRef }), color: 'success' })
    }
  })
}

async function saveDecision(input: Required<UpdateDecisionInput>) {
  const decision = openDecision.value
  if (await run(() => decision ? updateDecision(decision.id, input) : createDecision(input))) {
    decisionOpen.value = false
  }
}

async function deleteDecision() {
  if (openDecision.value && await run(() => removeDecision(openDecision.value!.id))) {
    decisionOpen.value = false
  }
}
</script>

<template>
  <div class="space-y-4">
    <div class="flex items-center justify-between gap-2">
      <UTabs
        v-model="tab"
        :items="tabs"
        :content="false"
        size="xs"
        class="w-fit"
      />
      <UButton
        v-if="canEdit"
        :label="tab === 'risks' ? t('registers.risks.new') : t('registers.decisions.new')"
        icon="i-lucide-plus"
        color="neutral"
        variant="outline"
        @click="tab === 'risks' ? showRisk(null) : showDecision(null)"
      />
    </div>

    <template v-if="tab === 'risks'">
      <UEmpty
        v-if="!risks.length"
        icon="i-lucide-shield-alert"
        :title="t('registers.risks.empty')"
        :description="t('registers.risks.emptyHelp')"
      />
      <UTable
        v-else
        v-model:sorting="riskSorting"
        :data="risks"
        :columns="riskColumns"
        class="cursor-pointer"
        @select="(_, row) => showRisk(row.original)"
      />
    </template>
    <template v-else>
      <UEmpty
        v-if="!decisions.length"
        icon="i-lucide-gavel"
        :title="t('registers.decisions.empty')"
        :description="t('registers.decisions.emptyHelp')"
      />
      <UTable
        v-else
        :data="decisions"
        :columns="decisionColumns"
        class="cursor-pointer"
        @select="(_, row) => showDecision(row.original)"
      />
    </template>

    <RegistersRiskSlideover
      v-model:open="riskOpen"
      :risk="openRisk"
      :milestones="milestones"
      :releases="showReleases ? releases : undefined"
      :editable="canEdit"
      @save="saveRisk"
      @remove="deleteRisk"
      @create-task="riskTask"
    />
    <RegistersDecisionSlideover
      v-model:open="decisionOpen"
      :decision="openDecision"
      :decisions="decisions"
      :tasks="tasks"
      :editable="canEdit"
      @save="saveDecision"
      @remove="deleteDecision"
    />
  </div>
</template>
