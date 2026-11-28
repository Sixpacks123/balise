<script setup lang="ts">
import { h, resolveComponent } from 'vue'
import { taskPriorities, taskStatuses } from '#shared/schemas/tasks'
import type { TableColumn } from '@nuxt/ui'

defineOptions({ inheritAttrs: false })

const props = defineProps<{ tasks: TaskItem[], members: MemberItem[], labels: LabelItem[] }>()
const emit = defineEmits<{ open: [task: TaskItem] }>()

const UIcon = resolveComponent('UIcon')
const UButton = resolveComponent('UButton')
const UBadge = resolveComponent('UBadge')
const TasksLabels = resolveComponent('TasksLabels')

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

const columns = computed<TableColumn<TaskItem>[]>(() => [
  { accessorKey: 'number', id: 'ref', header: sortable('Ref'), cell: ({ row }) => h('span', { class: 'text-muted' }, row.original.ref) },
  {
    accessorKey: 'status',
    header: sortable('Status'),
    sortingFn: (a, b) => taskStatuses.indexOf(a.original.status) - taskStatuses.indexOf(b.original.status),
    cell: ({ row }) => h('span', { class: 'flex items-center gap-1.5' }, [
      h(UIcon, { name: statusMeta[row.original.status].icon, class: 'size-4' }),
      statusMeta[row.original.status].label
    ])
  },
  {
    accessorKey: 'title',
    header: 'Title',
    cell: ({ row }) => h('span', { class: 'flex items-center gap-2' }, [
      h('span', { class: 'text-highlighted font-medium' }, row.original.title),
      openBlockers(row.original).length ? h(UBadge, { label: 'Blocked', color: 'warning', variant: 'subtle', size: 'sm', icon: 'i-lucide-lock' }) : null
    ])
  },
  { accessorKey: 'priority', header: sortable('Priority'), sortingFn: (a, b) => taskPriorities.indexOf(a.original.priority) - taskPriorities.indexOf(b.original.priority), cell: ({ row }) => row.original.priority === 'none' ? null : priorityMeta[row.original.priority].label },
  { id: 'assignee', header: 'Assignee', cell: ({ row }) => props.members.find(m => m.userId === row.original.assigneeId)?.name ?? null },
  { id: 'labels', header: 'Labels', cell: ({ row }) => h(TasksLabels, { labelIds: row.original.labelIds, labels: props.labels }) },
  { accessorKey: 'dueDate', header: sortable('Due'), sortUndefined: 'last' }
])
</script>

<template>
  <UEmpty
    v-if="!tasks.length"
    icon="i-lucide-list-todo"
    title="No task"
    description="Create a task or change the filters."
  />
  <UTable
    v-else
    v-model:sorting="sorting"
    :data="tasks"
    :columns="columns"
    class="shrink-0 cursor-pointer"
    :ui="{
      base: 'table-fixed border-separate border-spacing-0',
      thead: '[&>tr]:bg-elevated/50 [&>tr]:after:content-none',
      tbody: '[&>tr]:last:[&>td]:border-b-0',
      th: 'py-2 first:rounded-l-lg last:rounded-r-lg border-y border-default first:border-l last:border-r',
      td: 'border-b border-default',
      separator: 'h-0'
    }"
    @select="(_, row) => emit('open', row.original)"
  />
</template>
