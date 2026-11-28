<script setup lang="ts">
import type { DropdownMenuItem } from '@nuxt/ui'
import { taskPriorities, taskStatuses, type BulkTaskChanges } from '#shared/schemas/tasks'

const props = defineProps<{
  count: number
  members: MemberItem[]
  labels: LabelItem[]
  /** Only for tasks of one project: a milestone belongs to a project. */
  milestones?: MilestoneItem[]
}>()
const emit = defineEmits<{ update: [changes: BulkTaskChanges], delete: [], clear: [] }>()

const deleteOpen = ref(false)

const statusItems = taskStatuses.map(status => ({ label: statusMeta[status].label, icon: statusMeta[status].icon, onSelect: () => emit('update', { status }) }))
const priorityItems = taskPriorities.map(priority => ({ label: priorityMeta[priority].label, icon: priorityMeta[priority].icon, onSelect: () => emit('update', { priority }) }))

const assigneeItems = computed<DropdownMenuItem[][]>(() => [
  [{ label: 'Unassigned', icon: 'i-lucide-user-x', onSelect: () => emit('update', { assigneeId: null }) }],
  props.members.filter(m => m.role !== 'viewer').map(m => ({ label: m.name, onSelect: () => emit('update', { assigneeId: m.userId }) }))
])

const labelItems = computed<DropdownMenuItem[]>(() => [
  { label: 'Add label', icon: 'i-lucide-plus', children: props.labels.map(l => ({ label: l.name, onSelect: () => emit('update', { addLabelIds: [l.id] }) })) },
  { label: 'Remove label', icon: 'i-lucide-minus', children: props.labels.map(l => ({ label: l.name, onSelect: () => emit('update', { removeLabelIds: [l.id] }) })) }
])

const milestoneItems = computed<DropdownMenuItem[][]>(() => [
  [{ label: 'No milestone', icon: 'i-lucide-circle-off', onSelect: () => emit('update', { milestoneId: null }) }],
  (props.milestones ?? []).filter(m => !m.closedAt).map(m => ({ label: m.name, onSelect: () => emit('update', { milestoneId: m.id }) }))
])

function confirmDelete() {
  deleteOpen.value = false
  emit('delete')
}
</script>

<template>
  <div class="flex flex-wrap items-center gap-1.5 rounded-lg border border-default bg-elevated/50 p-1.5">
    <span class="px-2 text-sm font-medium">{{ count }} selected</span>
    <UDropdownMenu :items="statusItems">
      <UButton
        label="Status"
        color="neutral"
        variant="ghost"
        trailing-icon="i-lucide-chevron-down"
      />
    </UDropdownMenu>
    <UDropdownMenu :items="priorityItems">
      <UButton
        label="Priority"
        color="neutral"
        variant="ghost"
        trailing-icon="i-lucide-chevron-down"
      />
    </UDropdownMenu>
    <UDropdownMenu :items="assigneeItems">
      <UButton
        label="Assignee"
        color="neutral"
        variant="ghost"
        trailing-icon="i-lucide-chevron-down"
      />
    </UDropdownMenu>
    <UDropdownMenu v-if="labels.length" :items="labelItems">
      <UButton
        label="Labels"
        color="neutral"
        variant="ghost"
        trailing-icon="i-lucide-chevron-down"
      />
    </UDropdownMenu>
    <UDropdownMenu v-if="milestones" :items="milestoneItems">
      <UButton
        label="Milestone"
        color="neutral"
        variant="ghost"
        trailing-icon="i-lucide-chevron-down"
      />
    </UDropdownMenu>
    <UButton
      label="Delete"
      icon="i-lucide-trash"
      color="error"
      variant="ghost"
      @click="deleteOpen = true"
    />
    <UButton
      icon="i-lucide-x"
      color="neutral"
      variant="ghost"
      aria-label="Clear selection"
      class="ms-auto"
      @click="emit('clear')"
    />

    <UModal v-model:open="deleteOpen" :title="`Delete ${count} task${count > 1 ? 's' : ''}?`" description="This cannot be undone.">
      <template #footer>
        <div class="flex w-full justify-end gap-2">
          <UButton
            label="Cancel"
            color="neutral"
            variant="ghost"
            @click="deleteOpen = false"
          />
          <UButton label="Delete" color="error" @click="confirmDelete" />
        </div>
      </template>
    </UModal>
  </div>
</template>
