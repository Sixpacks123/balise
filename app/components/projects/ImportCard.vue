<script setup lang="ts">
import type { TableColumn } from '@nuxt/ui'
import { importFields, importSources, type ImportField, type ImportSource } from '#shared/schemas/imports'
import { taskPriorities, taskStatuses, type TaskPriority, type TaskStatus } from '#shared/schemas/tasks'

type Row = ImportPreview['rows'][number]

const props = defineProps<{ projectId: string }>()

const { t } = useI18n()
const { run, busy } = useToastAction()
const { preview, run: runImport } = useTaskImport(() => props.projectId)

const source = ref<ImportSource>('csv')
const file = ref<File | null>(null)
const content = ref('')
const columns = ref<Partial<Record<ImportField, string | null>>>({})
const statuses = ref<Record<string, TaskStatus>>({})
const priorities = ref<Record<string, TaskPriority>>({})
const result = ref<ImportPreview | null>(null)

const sourceItems = computed(() => importSources.map(value => ({ label: t(`taskImport.sources.${value}`), value })))
const statusItems = computed(() => taskStatuses.map(value => ({ label: t(`tasks.status.${value}`), value })))
const priorityItems = computed(() => taskPriorities.map(value => ({ label: t(`tasks.priority.${value}`), value })))

const input = () => ({ source: source.value, content: content.value, columns: columns.value, statuses: statuses.value, priorities: priorities.value })

function refresh() {
  return run(async () => {
    result.value = content.value ? await preview(input()) : null
  })
}

watch([source, file], async () => {
  columns.value = {}
  statuses.value = {}
  priorities.value = {}
  result.value = null
  content.value = file.value ? await file.value.text() : ''
  await refresh()
})

function setColumn(field: ImportField, header: string | null) {
  columns.value[field] = header
  refresh()
}

function setStatus(value: string, status: TaskStatus) {
  statuses.value[value] = status
  refresh()
}

function setPriority(value: string, priority: TaskPriority) {
  priorities.value[value] = priority
  refresh()
}

const hasIssue = (row: Row) => row.errors.length > 0 || row.warnings.length > 0
const importable = computed(() => result.value?.rows.filter(row => !row.errors.length).length ?? 0)
const skipped = computed(() => (result.value?.rows.length ?? 0) - importable.value)
const shownRows = computed(() => {
  const rows = result.value?.rows ?? []
  return [...rows.filter(hasIssue), ...rows.filter(row => !hasIssue(row))].slice(0, 100)
})

const tableColumns = computed<TableColumn<Row>[]>(() => [
  { accessorKey: 'row', header: t('taskImport.row') },
  { accessorKey: 'title', header: t('tasks.fields.title') },
  { accessorKey: 'status', header: t('tasks.fields.status') },
  { accessorKey: 'assignee', header: t('tasks.fields.assignee') },
  { accessorKey: 'dueDate', header: t('tasks.fields.dueDate') },
  { id: 'issues', header: t('taskImport.issues.title') }
])

async function submit() {
  const count = importable.value
  if (await run(() => runImport(input()), t('taskImport.done', { count }, count))) {
    file.value = null
  }
}
</script>

<template>
  <UPageCard :title="t('taskImport.title')" :description="t('taskImport.description')" variant="subtle">
    <div class="flex flex-wrap items-end gap-4">
      <UFormField :label="t('taskImport.source')">
        <USelect v-model="source" :items="sourceItems" class="w-64" />
      </UFormField>
      <UButton
        v-if="source === 'csv'"
        :label="t('taskImport.template')"
        icon="i-lucide-download"
        color="neutral"
        variant="link"
        to="/import-template.csv"
        external
        download
      />
    </div>

    <UFileUpload
      v-model="file"
      :label="t('taskImport.file')"
      :description="t('taskImport.fileHelp')"
      :accept="source === 'trello' ? '.json' : '.csv'"
      layout="list"
      class="w-full"
    />

    <template v-if="result">
      <div v-if="result.columns" class="grid sm:grid-cols-2 gap-3">
        <UFormField v-for="field in importFields" :key="field" :label="t(`tasks.fields.${field}`)">
          <USelectMenu
            :model-value="result.columns[field] ?? undefined"
            :items="result.headers"
            :placeholder="t('taskImport.notImported')"
            clear
            class="w-full"
            @update:model-value="header => setColumn(field, header ?? null)"
          />
        </UFormField>
      </div>

      <div v-if="Object.keys(result.statuses).length || Object.keys(result.priorities).length" class="grid sm:grid-cols-2 gap-3">
        <UFormField v-for="(status, value) in result.statuses" :key="`status-${value}`" :label="t('taskImport.statusOf', { value })">
          <USelect
            :model-value="status"
            :items="statusItems"
            class="w-full"
            @update:model-value="next => setStatus(value, next)"
          />
        </UFormField>
        <UFormField v-for="(priority, value) in result.priorities" :key="`priority-${value}`" :label="t('taskImport.priorityOf', { value })">
          <USelect
            :model-value="priority"
            :items="priorityItems"
            class="w-full"
            @update:model-value="next => setPriority(value, next)"
          />
        </UFormField>
      </div>

      <ul class="text-sm space-y-1">
        <li>{{ t('taskImport.summary.tasks', { count: importable }, importable) }}</li>
        <li v-if="skipped" class="text-error">
          {{ t('taskImport.summary.skipped', { count: skipped }, skipped) }}
        </li>
        <li v-if="result.ignored" class="text-muted">
          {{ t('taskImport.summary.ignored', { count: result.ignored }, result.ignored) }}
        </li>
        <li v-if="result.newLabels.length" class="text-muted">
          {{ t('taskImport.summary.newLabels', { labels: result.newLabels.join(', ') }) }}
        </li>
      </ul>

      <UTable :data="shownRows" :columns="tableColumns" class="max-h-96">
        <template #status-cell="{ row }">
          {{ t(`tasks.status.${row.original.status}`) }}
        </template>
        <template #issues-cell="{ row }">
          <div class="flex flex-wrap gap-1">
            <UBadge
              v-for="code in row.original.errors"
              :key="code"
              :label="t(`taskImport.issues.${code}`)"
              color="error"
              variant="soft"
            />
            <UBadge
              v-for="code in row.original.warnings"
              :key="code"
              :label="t(`taskImport.issues.${code}`)"
              color="warning"
              variant="soft"
            />
          </div>
        </template>
      </UTable>
      <p v-if="result.rows.length > shownRows.length" class="text-sm text-muted">
        {{ t('taskImport.firstRows', { count: shownRows.length }) }}
      </p>

      <UButton
        :label="t('taskImport.import', { count: importable }, importable)"
        icon="i-lucide-upload"
        class="w-fit"
        :loading="busy"
        :disabled="!importable"
        @click="submit"
      />
    </template>
  </UPageCard>
</template>
