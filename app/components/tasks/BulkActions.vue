<script setup lang="ts">
import type { DropdownMenuItem } from '@nuxt/ui'
import { taskPriorities, taskStatuses, type BulkTaskChanges } from '#shared/schemas/tasks'

const props = defineProps<{
  count: number
  /** Shows the edit and delete actions; export is open to every reader. */
  editable: boolean
  members: MemberItem[]
  labels: LabelItem[]
  /** Only for tasks of one project: a milestone belongs to a project. */
  milestones?: MilestoneItem[]
  /** Statuses of the project; without them, status categories, for tasks of several projects. */
  statuses?: ProjectStatusItem[]
}>()
const emit = defineEmits<{ update: [changes: BulkTaskChanges], delete: [], export: [format: 'xlsx' | 'md' | 'clipboard'], clear: [] }>()

const { t } = useI18n()
const deleteOpen = ref(false)

const statusItems = computed(() => props.statuses
  ? props.statuses.map(status => ({ ...metaItem(statusView(status)), onSelect: () => emit('update', { statusId: status.id }) }))
  : taskStatuses.map(status => ({ ...metaItem(statusMeta[status]), onSelect: () => emit('update', { status }) })))
const priorityItems = taskPriorities.map(priority => ({ ...metaItem(priorityMeta[priority]), onSelect: () => emit('update', { priority }) }))

const assigneeItems = computed<DropdownMenuItem[][]>(() => [
  [{ label: t('bulk.unassigned'), icon: 'i-lucide-user-x', onSelect: () => emit('update', { assigneeId: null }) }],
  props.members.filter(m => m.role !== 'viewer').map(m => ({ label: m.name, avatar: { alt: m.name, color: avatarColor(m.name) }, onSelect: () => emit('update', { assigneeId: m.userId }) }))
])

const labelItems = computed<DropdownMenuItem[]>(() => [
  { label: t('bulk.addLabel'), icon: 'i-lucide-plus', children: props.labels.map(l => ({ label: l.name, chip: { color: l.color }, onSelect: () => emit('update', { addLabelIds: [l.id] }) })) },
  { label: t('bulk.removeLabel'), icon: 'i-lucide-minus', children: props.labels.map(l => ({ label: l.name, chip: { color: l.color }, onSelect: () => emit('update', { removeLabelIds: [l.id] }) })) }
])

const milestoneItems = computed<DropdownMenuItem[][]>(() => [
  [{ label: t('bulk.noMilestone'), icon: 'i-lucide-circle-off', onSelect: () => emit('update', { milestoneId: null }) }],
  (props.milestones ?? []).filter(m => !m.closedAt).map(m => ({ label: m.name, icon: 'i-lucide-milestone', onSelect: () => emit('update', { milestoneId: m.id }) }))
])

const exportItems = computed<DropdownMenuItem[]>(() => [
  { label: t('bulk.exportExcel'), icon: 'i-lucide-file-spreadsheet', onSelect: () => emit('export', 'xlsx') },
  { label: t('bulk.exportMarkdown'), icon: 'i-lucide-file-text', onSelect: () => emit('export', 'md') },
  { label: t('bulk.copyMarkdown'), icon: 'i-lucide-clipboard-copy', onSelect: () => emit('export', 'clipboard') }
])

function confirmDelete() {
  deleteOpen.value = false
  emit('delete')
}
</script>

<template>
  <div class="flex flex-wrap items-center gap-1.5 rounded-lg border border-default bg-elevated/50 p-1.5">
    <UBadge
      :label="$t('bulk.selected', { count })"
      icon="i-lucide-check-check"
      variant="soft"
      class="rounded-full mx-1"
    />
    <template v-if="editable">
      <UDropdownMenu :items="statusItems">
        <UButton
          :label="$t('bulk.status')"
          icon="i-lucide-circle-dot"
          color="neutral"
          variant="ghost"
          trailing-icon="i-lucide-chevron-down"
        />
      </UDropdownMenu>
      <UDropdownMenu :items="priorityItems">
        <UButton
          :label="$t('bulk.priority')"
          icon="i-lucide-signal-high"
          color="neutral"
          variant="ghost"
          trailing-icon="i-lucide-chevron-down"
        />
      </UDropdownMenu>
      <UDropdownMenu :items="assigneeItems">
        <UButton
          :label="$t('bulk.assignee')"
          icon="i-lucide-user"
          color="neutral"
          variant="ghost"
          trailing-icon="i-lucide-chevron-down"
        />
      </UDropdownMenu>
      <UDropdownMenu v-if="labels.length" :items="labelItems">
        <UButton
          :label="$t('bulk.labels')"
          icon="i-lucide-tag"
          color="neutral"
          variant="ghost"
          trailing-icon="i-lucide-chevron-down"
        />
      </UDropdownMenu>
      <UDropdownMenu v-if="milestones" :items="milestoneItems">
        <UButton
          :label="$t('bulk.milestone')"
          icon="i-lucide-milestone"
          color="neutral"
          variant="ghost"
          trailing-icon="i-lucide-chevron-down"
        />
      </UDropdownMenu>
      <UButton
        :label="$t('bulk.delete')"
        icon="i-lucide-trash"
        color="error"
        variant="ghost"
        @click="deleteOpen = true"
      />
    </template>
    <UDropdownMenu :items="exportItems">
      <UButton
        :label="$t('common.export')"
        icon="i-lucide-file-down"
        color="neutral"
        variant="ghost"
        trailing-icon="i-lucide-chevron-down"
      />
    </UDropdownMenu>
    <UButton
      icon="i-lucide-x"
      color="neutral"
      variant="ghost"
      :aria-label="$t('bulk.clear')"
      class="ms-auto"
      @click="emit('clear')"
    />

    <UModal v-model:open="deleteOpen" :title="$t('bulk.confirmTitle', { count }, count)" :description="$t('bulk.confirmDescription')">
      <template #footer>
        <div class="flex w-full justify-end gap-2">
          <UButton
            :label="$t('bulk.cancel')"
            color="neutral"
            variant="ghost"
            @click="deleteOpen = false"
          />
          <UButton
            :label="$t('bulk.delete')"
            icon="i-lucide-trash"
            color="error"
            @click="confirmDelete"
          />
        </div>
      </template>
    </UModal>
  </div>
</template>
