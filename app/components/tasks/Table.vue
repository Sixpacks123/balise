<script setup lang="ts">
import { h, resolveComponent, type VNodeChild } from 'vue'
import { taskPriorities, taskStatuses } from '#shared/schemas/tasks'
import type { BulkTaskChanges, FieldValue } from '#shared/schemas/tasks'
import { emptyTableLayout } from '#shared/schemas/layouts'
import type { TableColumn } from '@nuxt/ui'

const props = defineProps<{
  tasks: TaskItem[]
  members: MemberItem[]
  labels: LabelItem[]
  /** Enables the bulk edit and delete actions. Selection and export are always on. */
  bulk?: { update: (taskIds: string[], changes: BulkTaskChanges) => Promise<void>, remove: (taskIds: string[]) => Promise<void> }
  milestones?: MilestoneItem[]
  mergeRequests?: Record<string, TaskMergeRequest>
  /** Custom fields of the project: one column each, edited in the cell when update is given. */
  fields?: CustomFieldItem[]
  /** Project whose column layout the user keeps, or 'all' for the workspace list. */
  layoutOf: string | 'all'
  /** Makes the cells editable in place, for members who can edit. */
  update?: (task: TaskItem, changes: TaskChanges) => Promise<void>
}>()
const emit = defineEmits<{ open: [task: TaskItem] }>()

const { t } = useI18n()
const toast = useToast()
const UCheckbox = resolveComponent('UCheckbox')

const ULink = resolveComponent('ULink')
const UBadge = resolveComponent('UBadge')
const TasksLabels = resolveComponent('TasksLabels')
const TasksStatusBadge = resolveComponent('TasksStatusBadge')
const TasksPriorityBadge = resolveComponent('TasksPriorityBadge')
const TasksAssignee = resolveComponent('TasksAssignee')
const TasksDueDate = resolveComponent('TasksDueDate')
const TasksFieldInput = resolveComponent('TasksFieldInput')
const GitlabMergeRequestBadge = resolveComponent('GitlabMergeRequestBadge')
const TasksTableCell = resolveComponent('TasksTableCell')

const { canEdit } = usePermissions()
const editable = computed(() => !!props.update && canEdit.value)

async function save(task: TaskItem, changes: TaskChanges) {
  try {
    await props.update!(task, changes)
  } catch (error) {
    toast.add({ title: errorMessage(error), color: 'error' })
  }
}

/** The editable cell when the table is editable, else the given read-only content. */
function cell(task: TaskItem, column: 'title' | 'status' | 'priority' | 'assignee' | 'labels' | 'dueDate', readOnly: () => VNodeChild, extra?: () => VNodeChild) {
  if (!editable.value) {
    return readOnly()
  }
  return h(TasksTableCell, {
    task,
    column,
    members: props.members,
    labels: props.labels,
    onUpdate: (changes: TaskChanges) => save(task, changes)
  }, extra ? { default: extra } : undefined)
}

const TableSortHeader = resolveComponent('TableSortHeader')
const sortable = (label: string): TableColumn<TaskItem>['header'] => ({ column }) => h(TableSortHeader, { column, label })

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

const { downloadSelection, copySelectionMarkdown } = useExports()

async function exportSelection(format: 'xlsx' | 'md' | 'clipboard') {
  const taskIds = rows().filter(row => row.getIsSelected()).map(row => row.original.id)
  try {
    if (format === 'clipboard') {
      await copySelectionMarkdown(taskIds)
      toast.add({ title: t('bulk.copied'), icon: 'i-lucide-clipboard-check', color: 'success' })
    } else {
      await downloadSelection({ taskIds, format })
    }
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

const table = useTemplateRef('table')
const activeId = ref<string>()

/** Rows in their displayed order, after sorting. */
function rows() {
  return table.value?.tableApi.getRowModel().rows ?? []
}

function move(step: number) {
  const list = rows()
  if (!list.length) return
  const index = list.findIndex(row => row.id === activeId.value)
  const target = index === -1 ? 0 : Math.min(list.length - 1, Math.max(0, index + step))
  activeId.value = list[target]!.id
  nextTick(() => table.value?.$el.querySelectorAll('tbody tr')[target]?.scrollIntoView({ block: 'nearest' }))
}

function active() {
  return rows().find(row => row.id === activeId.value)
}

useShortcuts('shortcuts.groups.list', () => props.tasks.length
  ? [
      { keys: 'j', label: 'shortcuts.next', run: () => move(1) },
      { keys: 'k', label: 'shortcuts.previous', run: () => move(-1) },
      { keys: 'enter', label: 'shortcuts.open', run: () => active() && emit('open', active()!.original) },
      ...props.bulk ? [{ keys: 'x', label: 'shortcuts.select', run: () => active()?.toggleSelected() }] : [],
      { keys: 'e', label: 'shortcuts.editTitle', run: () => active() && navigateTo({ path: taskPath(active()!.original.ref), query: { edit: 'title' } }) }
    ]
  : [])

const taskColumns = computed<TableColumn<TaskItem>[]>(() => [
  { accessorKey: 'number', id: 'ref', header: sortable(t('tasks.fields.ref')), cell: ({ row }) => h('span', { class: 'text-muted' }, row.original.ref) },
  {
    accessorKey: 'status',
    header: sortable(t('tasks.fields.status')),
    sortingFn: (a, b) => taskStatuses.indexOf(a.original.status) - taskStatuses.indexOf(b.original.status),
    cell: ({ row }) => cell(row.original, 'status', () => h(TasksStatusBadge, { status: row.original.status }))
  },
  {
    accessorKey: 'title',
    header: t('tasks.fields.title'),
    cell: ({ row }) => {
      const badges = () => [
        openBlockers(row.original).length ? h(UBadge, { label: t('tasks.blocked'), color: 'warning', variant: 'subtle', size: 'sm', icon: 'i-lucide-lock' }) : null,
        props.mergeRequests?.[row.original.id] ? h(GitlabMergeRequestBadge, { mergeRequest: props.mergeRequests[row.original.id] }) : null
      ]
      return cell(row.original, 'title', () => h('span', { class: 'flex items-center gap-2' }, [
        h(ULink, { to: taskPath(row.original.ref), class: 'text-highlighted font-medium', onClick: (event: MouseEvent) => event.stopPropagation() }, () => row.original.title),
        ...badges()
      ]), badges)
    }
  },
  { accessorKey: 'priority', header: sortable(t('tasks.fields.priority')), sortingFn: (a, b) => taskPriorities.indexOf(a.original.priority) - taskPriorities.indexOf(b.original.priority), cell: ({ row }) => cell(row.original, 'priority', () => row.original.priority === 'none' ? null : h(TasksPriorityBadge, { priority: row.original.priority })) },
  {
    id: 'assignee',
    header: t('tasks.fields.assignee'),
    cell: ({ row }) => cell(row.original, 'assignee', () => {
      const name = props.members.find(m => m.userId === row.original.assigneeId)?.name
      return name ? h(TasksAssignee, { name }) : null
    })
  },
  { id: 'labels', header: t('tasks.fields.labels'), cell: ({ row }) => cell(row.original, 'labels', () => h(TasksLabels, { labelIds: row.original.labelIds, labels: props.labels })) },
  {
    accessorKey: 'dueDate',
    header: sortable(t('tasks.fields.due')),
    sortUndefined: 'last',
    cell: ({ row }) => cell(row.original, 'dueDate', () => row.original.dueDate ? h(TasksDueDate, { date: row.original.dueDate, done: ['done', 'canceled'].includes(row.original.status) }) : null)
  },
  ...(props.fields ?? []).map((field): TableColumn<TaskItem> => ({
    id: `field:${field.id}`,
    header: field.name,
    meta: { class: { td: 'py-1' } },
    cell: ({ row }) => editable.value
      ? h('div', { class: 'min-w-0', onClick: (event: MouseEvent) => event.stopPropagation() }, h(TasksFieldInput, {
          'field': field,
          'members': props.members,
          'compact': true,
          'modelValue': row.original.fields[field.id],
          'onUpdate:modelValue': (value: FieldValue | null | undefined) => save(row.original, { fields: { [field.id]: value ?? null } })
        }))
      : h('span', { class: 'block truncate' }, fieldText(field, row.original.fields[field.id], props.members))
  }))
])

const { layout, save: saveLayout } = useTableLayout(() => props.layoutOf)

/** Default widths, custom fields included; the title takes the space left. */
const defaultWidths: Record<string, number> = { ref: 96, status: 150, priority: 120, assignee: 180, labels: 200, dueDate: 130 }
const fieldWidth = 180
const minWidth = 48
const maxWidth = 1200
const fixedColumns = ['title']

function columnId(column: TableColumn<TaskItem>) {
  return column.id ?? (column as { accessorKey: string }).accessorKey
}

const columnLabels = computed(() => ({
  ref: t('tasks.fields.ref'),
  status: t('tasks.fields.status'),
  title: t('tasks.fields.title'),
  priority: t('tasks.fields.priority'),
  assignee: t('tasks.fields.assignee'),
  labels: t('tasks.fields.labels'),
  dueDate: t('tasks.fields.due'),
  ...Object.fromEntries((props.fields ?? []).map(field => [`field:${field.id}`, field.name]))
} as Record<string, string>))

type ResizableHeader = { getResizeHandler: () => (event: unknown) => void, column: { getIsResizing: () => boolean, resetSize: () => void } }

function resizeHandle(header: ResizableHeader) {
  return h('div', {
    'role': 'separator',
    'aria-orientation': 'vertical',
    'aria-label': t('tasks.columns.resize'),
    'class': ['absolute end-0 inset-y-0 w-1.5 cursor-col-resize select-none touch-none hover:bg-primary/40', header.column.getIsResizing() && 'bg-primary/60'],
    'onMousedown': header.getResizeHandler(),
    'onTouchstart': header.getResizeHandler(),
    'onDblclick': () => header.column.resetSize(),
    'onClick': (event: MouseEvent) => event.stopPropagation()
  })
}

const columns = computed<TableColumn<TaskItem>[]>(() => [
  selectColumn,
  ...taskColumns.value.map((column): TableColumn<TaskItem> => {
    const id = columnId(column)
    if (fixedColumns.includes(id)) {
      return { ...column, id, enableHiding: false, enableResizing: false }
    }
    const header = column.header
    return {
      ...column,
      id,
      size: defaultWidths[id] ?? fieldWidth,
      minSize: minWidth,
      maxSize: maxWidth,
      header: context => h('div', { class: 'flex items-center' }, [
        typeof header === 'function' ? header(context) : header,
        resizeHandle(context.header)
      ]),
      meta: {
        class: { ...column.meta?.class, th: 'relative' },
        style: {
          th: cell => ({ width: `${cell.getSize()}px`, minWidth: `${cell.getSize()}px` }),
          td: cell => ({ width: `${cell.column.getSize()}px` })
        }
      }
    }
  })
])

const columnIds = computed(() => taskColumns.value.map(columnId))

const columnOrder = computed(() => {
  const known = layout.value.order.filter(id => columnIds.value.includes(id))
  return ['select', ...known, ...columnIds.value.filter(id => !known.includes(id))]
})
const columnVisibility = computed(() => Object.fromEntries(layout.value.hidden.map(id => [id, false])))

// Widths change on every mouse move while resizing: shown at once, saved once the drag stops.
const sizing = ref<Record<string, number>>({})
watch(() => layout.value.widths, (widths) => {
  sizing.value = { ...widths }
}, { immediate: true })
const saveWidths = useDebounceFn((widths: Record<string, number>) => saveLayout({ ...layout.value, widths }), 400)

function setSizing(widths: Record<string, number> | undefined = {}) {
  sizing.value = widths
  const rounded = Object.entries(widths).map(([id, width]) => [id, Math.min(maxWidth, Math.max(minWidth, Math.round(width)))])
  saveWidths(Object.fromEntries(rounded)).catch(showError)
}

const chooserColumns = computed(() => columnOrder.value
  .filter(id => id !== 'select')
  .map(id => ({ id, label: columnLabels.value[id] ?? id, visible: !layout.value.hidden.includes(id), fixed: fixedColumns.includes(id) })))

function toggleColumn(id: string, visible: boolean) {
  const hidden = layout.value.hidden.filter(other => other !== id)
  saveLayout({ ...layout.value, hidden: visible ? hidden : [...hidden, id] }).catch(showError)
}

function moveColumn(index: number, step: -1 | 1) {
  const order = chooserColumns.value.map(column => column.id)
  const [id] = order.splice(index, 1)
  order.splice(index + step, 0, id!)
  saveLayout({ ...layout.value, order }).catch(showError)
}

function resetLayout() {
  saveLayout(emptyTableLayout()).catch(showError)
}

function showError(error: unknown) {
  toast.add({ title: errorMessage(error), color: 'error' })
}
</script>

<template>
  <UEmpty
    v-if="!tasks.length"
    icon="i-lucide-list-todo"
    :title="t('tasks.empty')"
    :description="t('tasks.emptyDescription')"
  />
  <TasksBulkActions
    v-if="selectedIds.length"
    :count="selectedIds.length"
    :editable="!!bulk"
    :members="members"
    :labels="labels"
    :milestones="milestones"
    @update="changes => runBulk(ids => bulk!.update(ids, changes))"
    @delete="runBulk(ids => bulk!.remove(ids))"
    @export="exportSelection"
    @clear="selection = {}"
  />
  <div v-if="tasks.length" class="flex justify-end">
    <UPopover>
      <UButton
        :label="t('tasks.columns.title')"
        icon="i-lucide-columns-3"
        color="neutral"
        variant="ghost"
        size="sm"
      />
      <template #content>
        <div class="p-2 space-y-1 w-64">
          <div
            v-for="(column, index) in chooserColumns"
            :key="column.id"
            class="flex items-center gap-2 rounded-md px-1.5 py-1 hover:bg-elevated/60"
          >
            <UCheckbox
              :model-value="column.visible"
              :label="column.label"
              :disabled="column.fixed"
              class="flex-1"
              @update:model-value="(value: boolean | 'indeterminate') => toggleColumn(column.id, !!value)"
            />
            <UButton
              icon="i-lucide-arrow-up"
              color="neutral"
              variant="ghost"
              size="xs"
              :disabled="index === 0"
              :aria-label="t('tasks.columns.moveUp', { column: column.label })"
              @click="moveColumn(index, -1)"
            />
            <UButton
              icon="i-lucide-arrow-down"
              color="neutral"
              variant="ghost"
              size="xs"
              :disabled="index === chooserColumns.length - 1"
              :aria-label="t('tasks.columns.moveDown', { column: column.label })"
              @click="moveColumn(index, 1)"
            />
          </div>
          <USeparator class="my-1" />
          <UButton
            :label="t('tasks.columns.reset')"
            icon="i-lucide-rotate-ccw"
            color="neutral"
            variant="ghost"
            size="sm"
            block
            @click="resetLayout"
          />
        </div>
      </template>
    </UPopover>
  </div>
  <UTable
    v-if="tasks.length"
    ref="table"
    v-model:sorting="sorting"
    v-model:row-selection="selection"
    :column-order="columnOrder"
    :column-visibility="columnVisibility"
    :column-sizing="sizing"
    :column-sizing-options="{ enableColumnResizing: true, columnResizeMode: 'onChange' }"
    :data="tasks"
    :columns="columns"
    :get-row-id="(task: TaskItem) => task.id"
    class="shrink-0 cursor-pointer"
    :ui="{ base: 'table-fixed' }"
    :meta="{ class: { tr: row => row.id === activeId ? 'bg-elevated/70' : '' } }"
    @update:column-sizing="setSizing"
    @select="(_, row) => emit('open', row.original)"
  />
</template>
