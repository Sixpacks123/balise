<script setup lang="ts">
import { taskPriorities, taskStatuses, type TaskPriority, type TaskRecurrence, type TaskStatus } from '#shared/schemas/tasks'

const props = defineProps<{
  members: MemberItem[]
  labels: LabelItem[]
  planning: { milestones: MilestoneItem[], cycles: CycleItem[], releases: ReleaseItem[] }
}>()

const status = defineModel<TaskStatus>('status', { required: true })
const priority = defineModel<TaskPriority>('priority', { required: true })
const assigneeId = defineModel<string | null>('assigneeId', { required: true })
const dueDate = defineModel<string | null>('dueDate', { required: true })
const recurrence = defineModel<TaskRecurrence | null>('recurrence', { required: true })
const labelIds = defineModel<string[]>('labelIds', { required: true })
const milestoneId = defineModel<string | null>('milestoneId', { required: true })
const cycleId = defineModel<string | null>('cycleId', { required: true })
const releaseIds = defineModel<string[]>('releaseIds', { required: true })

const statusItems = taskStatuses.map(value => ({ label: statusMeta[value].label, icon: statusMeta[value].icon, value }))
const priorityItems = taskPriorities.map(value => ({ label: priorityMeta[value].label, icon: priorityMeta[value].icon, value }))
const memberItems = computed(() => [{ label: 'Unassigned', value: null }, ...props.members.map(m => ({ label: m.name, value: m.userId }))])
const labelItems = computed(() => props.labels.map(l => ({ label: l.name, value: l.id })))
const milestoneItems = computed(() => [{ label: 'No milestone', value: null }, ...props.planning.milestones.filter(m => !m.closedAt || m.id === milestoneId.value).map(m => ({ label: m.name, value: m.id }))])
const cycleItems = computed(() => [{ label: 'No cycle', value: null }, ...props.planning.cycles.map(c => ({ label: `${c.name} (${c.startDate} → ${c.endDate})`, value: c.id }))])
const releaseItems = computed(() => props.planning.releases.map(r => ({ label: r.name, value: r.id })))

const recurrenceItems = [
  { label: 'Does not repeat', value: null },
  { label: 'Every day', value: 'daily' },
  { label: 'Every week', value: 'weekly' },
  { label: 'Every month', value: 'monthly' }
]

const due = computed({
  get: () => dueDate.value ?? '',
  set: value => dueDate.value = value || null
})
</script>

<template>
  <div class="@container">
    <div class="grid grid-cols-1 @sm:grid-cols-2 gap-4">
      <UFormField label="Status" name="status">
        <USelect v-model="status" :items="statusItems" class="w-full" />
      </UFormField>
      <UFormField label="Priority" name="priority">
        <USelect v-model="priority" :items="priorityItems" class="w-full" />
      </UFormField>
      <UFormField label="Assignee" name="assigneeId">
        <USelect v-model="assigneeId" :items="memberItems" class="w-full" />
      </UFormField>
      <UFormField label="Due date" name="dueDate">
        <UInput v-model="due" type="date" class="w-full" />
      </UFormField>
      <UFormField
        label="Repeat"
        name="recurrence"
        description="A new task is created when this one is done."
        class="@sm:col-span-2"
      >
        <USelect v-model="recurrence" :items="recurrenceItems" class="w-full" />
      </UFormField>
      <UFormField label="Milestone" name="milestoneId">
        <USelect v-model="milestoneId" :items="milestoneItems" class="w-full" />
      </UFormField>
      <UFormField label="Cycle" name="cycleId">
        <USelect v-model="cycleId" :items="cycleItems" class="w-full" />
      </UFormField>
      <UFormField label="Releases" name="releaseIds" class="@sm:col-span-2">
        <USelect
          v-model="releaseIds"
          :items="releaseItems"
          multiple
          placeholder="No release"
          class="w-full"
        />
      </UFormField>
      <UFormField label="Labels" name="labelIds" class="@sm:col-span-2">
        <USelect
          v-model="labelIds"
          :items="labelItems"
          multiple
          placeholder="No label"
          class="w-full"
        />
      </UFormField>
    </div>
  </div>
</template>
