<script setup lang="ts">
import { taskPriorities, taskStatuses, type TaskPriority, type TaskRecurrence, type TaskStatus } from '#shared/schemas/tasks'
import { absenceOn } from '#shared/schemas/workload'

const props = defineProps<{
  members: MemberItem[]
  labels: LabelItem[]
  planning: { milestones: MilestoneItem[], cycles?: CycleItem[], releases?: ReleaseItem[] }
  /** Shows the epic field when given. */
  epics?: EpicItem[]
}>()

const { t, d } = useI18n()
const { absences } = useAbsences()

const status = defineModel<TaskStatus>('status', { required: true })
const priority = defineModel<TaskPriority>('priority', { required: true })
const assigneeId = defineModel<string | null>('assigneeId', { required: true })
const dueDate = defineModel<string | null>('dueDate', { required: true })
const recurrence = defineModel<TaskRecurrence | null>('recurrence', { required: true })
const labelIds = defineModel<string[]>('labelIds', { required: true })
const milestoneId = defineModel<string | null>('milestoneId', { required: true })
const cycleId = defineModel<string | null>('cycleId', { required: true })
const releaseIds = defineModel<string[]>('releaseIds', { required: true })
const epicId = defineModel<string | null>('epicId', { default: null })
/** The field whose menu is open, for keyboard shortcuts. */
const openField = defineModel<'status' | 'priority' | 'assigneeId' | 'dueDate' | 'labelIds'>('openField')

const dueInput = useTemplateRef('dueInput')
watch(openField, (field) => {
  if (field === 'dueDate') {
    const input = dueInput.value?.inputRef
    input?.focus()
    input?.showPicker?.()
    openField.value = undefined
  }
})

function menu(field: NonNullable<typeof openField.value>) {
  return {
    'open': openField.value === field,
    'onUpdate:open': (open: boolean) => openField.value = open ? field : undefined
  }
}

const statusItems = computed(() => taskStatuses.map(value => ({ ...metaItem(statusMeta[value]), value })))
const priorityItems = computed(() => taskPriorities.map(value => ({ ...metaItem(priorityMeta[value]), value })))
const memberItems = computed(() => [
  { label: t('tasks.unassigned'), icon: 'i-lucide-user-x', value: null },
  ...props.members.map(m => ({ label: m.name, avatar: { alt: m.name, color: avatarColor(m.name) }, value: m.userId }))
])
const assignee = computed(() => props.members.find(m => m.userId === assigneeId.value))
const awayAtDue = computed(() => {
  const absence = assigneeId.value && dueDate.value ? absenceOn(absences.value, assigneeId.value, dueDate.value) : undefined
  return absence && t('workload.awayAtDue', { from: shortDate(absence.startDate), to: shortDate(absence.endDate) })
})

function shortDate(value: string) {
  return d(new Date(`${value}T00:00:00`), { day: 'numeric', month: 'short' })
}
const labelItems = computed(() => props.labels.map(l => ({ label: l.name, chip: { color: l.color }, value: l.id })))
const milestoneItems = computed(() => [{ label: t('tasks.noMilestone'), value: null }, ...props.planning.milestones.filter(m => !m.closedAt || m.id === milestoneId.value).map(m => ({ label: m.name, value: m.id }))])
const cycleItems = computed(() => [{ label: t('tasks.noCycle'), value: null }, ...(props.planning.cycles ?? []).map(c => ({ label: `${c.name} (${c.startDate} → ${c.endDate})`, value: c.id }))])
const epicItems = computed(() => [{ label: t('tasks.noEpic'), value: null }, ...(props.epics ?? []).filter(e => e.status !== 'canceled' || e.id === epicId.value).map(e => ({ label: e.title, value: e.id }))])
const releaseItems = computed(() => (props.planning.releases ?? []).map(r => ({ label: r.name, value: r.id })))

const recurrenceItems = computed(() => [
  { label: t('tasks.recurrence.none'), value: null },
  { label: t('tasks.recurrence.daily'), value: 'daily' },
  { label: t('tasks.recurrence.weekly'), value: 'weekly' },
  { label: t('tasks.recurrence.monthly'), value: 'monthly' }
])

const due = computed({
  get: () => dueDate.value ?? '',
  set: value => dueDate.value = value || null
})
</script>

<template>
  <div class="@container">
    <div class="grid grid-cols-1 @sm:grid-cols-2 gap-4">
      <UFormField :label="t('tasks.fields.status')" name="status">
        <USelect
          v-model="status"
          v-bind="menu('status')"
          :items="statusItems"
          :icon="statusMeta[status].icon"
          :ui="{ leadingIcon: statusMeta[status].iconClass }"
          class="w-full"
        />
      </UFormField>
      <UFormField :label="t('tasks.fields.priority')" name="priority">
        <USelect
          v-model="priority"
          v-bind="menu('priority')"
          :items="priorityItems"
          :icon="priorityMeta[priority].icon"
          :ui="{ leadingIcon: priorityMeta[priority].iconClass }"
          class="w-full"
        />
      </UFormField>
      <UFormField
        :label="t('tasks.fields.assignee')"
        name="assigneeId"
        :help="awayAtDue || undefined"
        :ui="{ help: 'text-warning' }"
      >
        <USelect
          v-model="assigneeId"
          v-bind="menu('assigneeId')"
          :items="memberItems"
          :avatar="assignee ? { alt: assignee.name, color: avatarColor(assignee.name) } : undefined"
          :icon="assignee ? undefined : 'i-lucide-user-x'"
          class="w-full"
        />
      </UFormField>
      <UFormField :label="t('tasks.fields.dueDate')" name="dueDate">
        <UInput
          ref="dueInput"
          v-model="due"
          type="date"
          icon="i-lucide-calendar"
          class="w-full"
        />
      </UFormField>
      <UFormField
        :label="t('tasks.fields.repeat')"
        name="recurrence"
        :description="t('tasks.recurrence.help')"
        class="@sm:col-span-2"
      >
        <USelect
          v-model="recurrence"
          :items="recurrenceItems"
          icon="i-lucide-repeat"
          class="w-full"
        />
      </UFormField>
      <UFormField :label="t('tasks.fields.milestone')" name="milestoneId">
        <USelect
          v-model="milestoneId"
          :items="milestoneItems"
          icon="i-lucide-milestone"
          class="w-full"
        />
      </UFormField>
      <UFormField v-if="planning.cycles" :label="t('tasks.fields.cycle')" name="cycleId">
        <USelect
          v-model="cycleId"
          :items="cycleItems"
          icon="i-lucide-refresh-cw"
          class="w-full"
        />
      </UFormField>
      <UFormField
        v-if="epics"
        :label="t('tasks.fields.epic')"
        name="epicId"
        class="@sm:col-span-2"
      >
        <USelectMenu
          v-model="epicId"
          :items="epicItems"
          value-key="value"
          class="w-full"
        />
      </UFormField>
      <UFormField
        v-if="planning.releases"
        :label="t('tasks.fields.releases')"
        name="releaseIds"
        class="@sm:col-span-2"
      >
        <USelect
          v-model="releaseIds"
          :items="releaseItems"
          icon="i-lucide-rocket"
          multiple
          :placeholder="t('tasks.noRelease')"
          class="w-full"
        />
      </UFormField>
      <UFormField :label="t('tasks.fields.labels')" name="labelIds" class="@sm:col-span-2">
        <USelect
          v-model="labelIds"
          v-bind="menu('labelIds')"
          :items="labelItems"
          icon="i-lucide-tag"
          multiple
          :placeholder="t('tasks.noLabel')"
          class="w-full"
        />
      </UFormField>
    </div>
  </div>
</template>
