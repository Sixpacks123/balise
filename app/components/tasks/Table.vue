<script setup lang="ts">
import { h, resolveComponent } from 'vue'
import { taskPriorities, taskStatuses } from '#shared/schemas/tasks'
import type { BulkTaskChanges } from '#shared/schemas/tasks'
import type { TableColumn } from '@nuxt/ui'

const props = defineProps<{
  tasks: TaskItem[]
  members: MemberItem[]
  labels: LabelItem[]
  /** Enables multi-select and bulk actions. */
  bulk?: { update: (taskIds: string[], changes: BulkTaskChanges) => Promise<void>, remove: (taskIds: string[]) => Promise<void> }
  milestones?: MilestoneItem[]
  mergeRequests?: Record<string, TaskMergeRequest>
}>()
const emit = defineEmits<{ open: [task: TaskItem] }>()

const { t } = useI18n()
const toast = useToast()
const UCheckbox = resolveComponent('UCheckbox')

const ULink = resolveComponent('ULink')
const UButton = resolveComponent('UButton')
const UBadge = resolveComponent('UBadge')
const TasksLabels = resolveComponent('TasksLabels')
const TasksStatusBadge = resolveComponent('TasksStatusBadge')
const TasksPriorityBadge = resolveComponent('TasksPriorityBadge')
const TasksAssignee = resolveComponent('TasksAssignee')
const TasksDueDate = resolveComponent('TasksDueDate')
const GitlabMergeRequestBadge = resolveComponent('GitlabMergeRequestBadge')

function sortable(label: string): TableColumn<TaskItem>['header'] {
  return ({ column }) => {
    const sorted = column.getIsSorted()
    return h(UButton, {
      color: 'neutral',
      variant: 'ghost',
      label,
      icon: sorted ? (sorted === 'asc' ? 'i-lucide-arrow-up-narrow-wide' : 'i-lucide-arrow-down-wide-narrow') : 'i-lucide-arrow-up-down',
      class: '-mx-2.5',
      onClick: () => column.toggleSorting(sorted === 'asc')
    })
  }
}

const sorting = ref([{ id: 'ref', desc: true }])

const selection = ref<Record<string, boolean>>({})
const selectedIds = computed(() => props.tasks.filter(task => selection.value[task.id]).map(task => task.id))

async function runBulk(action: (taskIds: string[]) => Promise<void>) {
  try {
    await action(selectedIds.value)
    selection.value = {}
  } catch (error) {
    toast.add({ title: errorMessage(error), color: 'error' })
  }
}

const selectColumn: TableColumn<TaskItem> = {
  id: 'select',
  header: ({ table }) => h(UCheckbox, {
    'modelValue': table.getIsSomeRowsSelected() ? 'indeterminate' : table.getIsAllRowsSelected(),
    'onUpdate:modelValue': (value: boolean | 'indeterminate') => table.toggleAllRowsSelected(!!value),
    'aria-label': t('bulk.selectAll')
  }),
  cell: ({ row }) => h(UCheckbox, {
    'modelValue': row.getIsSelected(),
    'onUpdate:modelValue': (value: boolean | 'indeterminate') => row.toggleSelected(!!value),
    'aria-label': t('bulk.selectTask')
  }),
  meta: { class: { th: 'w-10', td: 'w-10' } }
}

const columns = computed<TableColumn<TaskItem>[]>(() => [
  ...props.bulk ? [selectColumn] : [],
  { accessorKey: 'number', id: 'ref', header: sortable(t('tasks.fields.ref')), cell: ({ row }) => h('span', { class: 'text-muted' }, row.original.ref) },
  {
    accessorKey: 'status',
    header: sortable(t('tasks.fields.status')),
    sortingFn: (a, b) => taskStatuses.indexOf(a.original.status) - taskStatuses.indexOf(b.original.status),
    cell: ({ row }) => h(TasksStatusBadge, { status: row.original.status })
  },
  {
    accessorKey: 'title',
    header: t('tasks.fields.title'),
    cell: ({ row }) => h('span', { class: 'flex items-center gap-2' }, [
      h(ULink, { to: taskPath(row.original.ref), class: 'text-highlighted font-medium', onClick: (event: MouseEvent) => event.stopPropagation() }, () => row.original.title),
      openBlockers(row.original).length ? h(UBadge, { label: t('tasks.blocked'), color: 'warning', variant: 'subtle', size: 'sm', icon: 'i-lucide-lock' }) : null,
      props.mergeRequests?.[row.original.id] ? h(GitlabMergeRequestBadge, { mergeRequest: props.mergeRequests[row.original.id] }) : null
    ])
  },
  { accessorKey: 'priority', header: sortable(t('tasks.fields.priority')), sortingFn: (a, b) => taskPriorities.indexOf(a.original.priority) - taskPriorities.indexOf(b.original.priority), cell: ({ row }) => row.original.priority === 'none' ? null : h(TasksPriorityBadge, { priority: row.original.priority }) },
  {
    id: 'assignee',
    header: t('tasks.fields.assignee'),
    cell: ({ row }) => {
      const name = props.members.find(m => m.userId === row.original.assigneeId)?.name
      return name ? h(TasksAssignee, { name }) : null
    }
  },
  { id: 'labels', header: t('tasks.fields.labels'), cell: ({ row }) => h(TasksLabels, { labelIds: row.original.labelIds, labels: props.labels }) },
  {
    accessorKey: 'dueDate',
    header: sortable(t('tasks.fields.due')),
    sortUndefined: 'last',
    cell: ({ row }) => row.original.dueDate ? h(TasksDueDate, { date: row.original.dueDate, done: ['done', 'canceled'].includes(row.original.status) }) : null
  }
])
</script>

<template>
  <UEmpty
    v-if="!tasks.length"
    icon="i-lucide-list-todo"
    :title="t('tasks.empty')"
    :description="t('tasks.emptyDescription')"
  />
  <TasksBulkActions
    v-if="bulk && selectedIds.length"
    :count="selectedIds.length"
    :members="members"
    :labels="labels"
    :milestones="milestones"
    @update="changes => runBulk(ids => bulk!.update(ids, changes))"
    @delete="runBulk(ids => bulk!.remove(ids))"
    @clear="selection = {}"
  />
  <UTable
    v-if="tasks.length"
    v-model:sorting="sorting"
    v-model:row-selection="selection"
    :data="tasks"
    :columns="columns"
    :get-row-id="(task: TaskItem) => task.id"
    class="shrink-0 cursor-pointer"
    :ui="{
      base: 'table-fixed border-separate border-spacing-0',
      thead: '[&>tr]:bg-elevated/50 [&>tr]:after:content-none',
      tbody: '[&>tr]:last:[&>td]:border-b-0 [&>tr]:transition-colors [&>tr]:hover:bg-elevated/50',
      th: 'py-2 first:rounded-l-lg last:rounded-r-lg border-y border-default first:border-l last:border-r',
      td: 'border-b border-default',
      separator: 'h-0'
    }"
    @select="(_, row) => emit('open', row.original)"
  />
</template>
