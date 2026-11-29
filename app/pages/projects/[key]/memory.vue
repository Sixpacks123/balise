<script setup lang="ts">
import { h, resolveComponent } from 'vue'
import type { TableColumn } from '@nuxt/ui'
import type { UpdateNoteInput } from '#shared/schemas/memory'

defineOptions({ inheritAttrs: false })

const props = defineProps<{ project: ProjectItem, tasks: TaskItem[] }>()

const { t, d } = useI18n()
const { run } = useToastAction()
const { canEdit } = usePermissions()
const { notes, create, update, remove } = useNotes(() => props.project.id)
const { memoryUrl } = useExports()

const UBadge = resolveComponent('UBadge')
const ULink = resolveComponent('ULink')
const TasksAssignee = resolveComponent('TasksAssignee')

const showReplaced = ref(false)
const visibleNotes = computed(() => showReplaced.value ? notes.value : notes.value.filter(note => !note.supersededById))
const kindColors = { fact: 'info', convention: 'primary', pitfall: 'warning' } as const

const columns = computed<TableColumn<NoteItem>[]>(() => [
  {
    accessorKey: 'kind',
    header: t('memory.kind'),
    cell: ({ row }) => row.original.supersededById
      ? h(UBadge, { label: t('memory.replaced'), color: 'neutral', variant: 'subtle', class: 'rounded-full' })
      : h(UBadge, { label: t(`memory.kinds.${row.original.kind}`), color: kindColors[row.original.kind], variant: 'subtle', class: 'rounded-full' })
  },
  {
    accessorKey: 'body',
    header: t('memory.note'),
    cell: ({ row }) => h('p', { class: ['whitespace-pre-line', row.original.supersededById ? 'text-muted line-through' : 'text-highlighted'] }, row.original.body)
  },
  {
    id: 'task',
    header: t('memory.task'),
    cell: ({ row }) => row.original.taskRef && h(ULink, { to: taskPath(row.original.taskRef), onClick: (event: Event) => event.stopPropagation() }, () => row.original.taskRef)
  },
  {
    id: 'author',
    header: t('memory.author'),
    cell: ({ row }) => row.original.authorName && h(TasksAssignee, { name: row.original.authorIsAgent ? `${row.original.authorName} (${t('common.agent')})` : row.original.authorName })
  },
  {
    accessorKey: 'createdAt',
    header: t('memory.date'),
    cell: ({ row }) => h('span', { class: 'text-muted' }, d(new Date(row.original.createdAt), { day: 'numeric', month: 'short', year: 'numeric' }))
  }
])

const open = ref(false)
const openNote = ref<NoteItem | null>(null)

function show(note: NoteItem | null) {
  openNote.value = note
  open.value = true
}

watch(notes, value => openNote.value &&= value.find(note => note.id === openNote.value!.id) ?? null)

async function save(input: Required<UpdateNoteInput>) {
  const note = openNote.value
  if (await run(() => note ? update(note.id, input) : create({ kind: input.kind, body: input.body, taskId: input.taskId, replacesId: null }))) {
    open.value = false
  }
}

async function deleteNote() {
  if (openNote.value && await run(() => remove(openNote.value!.id))) {
    open.value = false
  }
}
</script>

<template>
  <div class="space-y-4">
    <div class="flex items-center justify-between gap-2">
      <USwitch v-model="showReplaced" :label="t('memory.showReplaced')" />
      <div class="flex gap-1.5">
        <UButton
          :label="t('memory.export')"
          icon="i-lucide-download"
          color="neutral"
          variant="outline"
          :to="memoryUrl(project.id)"
          external
          download
        />
        <UButton
          v-if="canEdit"
          :label="t('memory.new')"
          icon="i-lucide-plus"
          color="neutral"
          variant="outline"
          @click="show(null)"
        />
      </div>
    </div>

    <UEmpty
      v-if="!visibleNotes.length"
      icon="i-lucide-brain"
      :title="t('memory.empty')"
      :description="t('memory.emptyHelp')"
    />
    <UTable
      v-else
      :data="visibleNotes"
      :columns="columns"
      class="cursor-pointer"
      @select="(_, row) => show(row.original)"
    />

    <MemoryNoteSlideover
      v-model:open="open"
      :note="openNote"
      :notes="notes"
      :tasks="tasks"
      :editable="canEdit"
      @save="save"
      @remove="deleteNote"
    />
  </div>
</template>
