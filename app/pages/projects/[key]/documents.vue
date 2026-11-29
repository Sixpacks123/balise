<script setup lang="ts">
import { h, resolveComponent } from 'vue'
import type { BreadcrumbItem, DropdownMenuItem, TableColumn } from '@nuxt/ui'

defineOptions({ inheritAttrs: false })

const props = defineProps<{ project: ProjectItem }>()

const { t, d, locale } = useI18n()
const route = useRoute()
const { run } = useToastAction()
const { canEdit } = usePermissions()
const { members } = useMembers()
const { folders, documents, upload, update, remove, createFolder, updateFolder, removeFolder, fileUrl } = useDocuments(() => props.project.id)

const UButton = resolveComponent('UButton')
const UBadge = resolveComponent('UBadge')
const UDropdownMenu = resolveComponent('UDropdownMenu')
const UIcon = resolveComponent('UIcon')
const ULink = resolveComponent('ULink')
const TasksAssignee = resolveComponent('TasksAssignee')
const TableSortHeader = resolveComponent('TableSortHeader')

type Row = { id: string, name: string, updatedAt: string, folder?: FolderItem, document?: DocumentItem }

const folderId = computed(() => typeof route.query.folder === 'string' ? route.query.folder : null)
const folderLink = (id: string | null) => ({ query: { ...route.query, folder: id ?? undefined } })
const search = ref('')

function ancestors(id: string | null) {
  const chain: FolderItem[] = []
  for (let folder = folders.value.find(f => f.id === id); folder; folder = folders.value.find(f => f.id === folder!.parentId)) {
    chain.unshift(folder)
  }
  return chain
}
const folderPath = (id: string | null) => ancestors(id).map(folder => folder.name).join(' / ')

const breadcrumb = computed<BreadcrumbItem[]>(() => [
  { label: t('documents.root'), icon: 'i-lucide-folder-open', to: folderLink(null) },
  ...ancestors(folderId.value).map(folder => ({ label: folder.name, to: folderLink(folder.id) }))
])

const rows = computed<Row[]>(() => {
  const query = search.value.trim().toLowerCase()
  const subfolders = query ? [] : folders.value.filter(folder => folder.parentId === folderId.value)
  const files = documents.value.filter(document => query ? document.name.toLowerCase().includes(query) : document.folderId === folderId.value)
  return [
    ...subfolders.map(folder => ({ id: folder.id, name: folder.name, updatedAt: folder.createdAt, folder })),
    ...files.map(document => ({ id: document.id, name: document.name, updatedAt: document.updatedAt, document }))
  ]
})

const memberName = (id: string | null) => members.value.find(member => member.userId === id)?.name
const formatDate = (value: string) => d(new Date(value), { day: 'numeric', month: 'short', year: 'numeric' })

function sortable(label: string): TableColumn<Row>['header'] {
  return ({ column }) => h(TableSortHeader, { column, label })
}
const sorting = ref([{ id: 'name', desc: false }])

function nameCell(row: Row) {
  if (row.folder) {
    return h(ULink, { to: folderLink(row.folder.id), class: 'inline-flex items-center gap-2 font-medium text-highlighted' }, () => [h(UIcon, { name: 'i-lucide-folder', class: 'size-4 text-muted' }), row.name])
  }
  const document = row.document!
  const type = document.versions[0]?.contentType ?? ''
  const label = [h(UIcon, { name: fileIcon(type), class: 'size-4 text-muted shrink-0' }), h('span', { class: 'truncate' }, row.name)]
  const linkClass = 'inline-flex max-w-md items-center gap-2 font-medium text-highlighted hover:underline'
  return type.startsWith('image/')
    ? h('button', { type: 'button', class: linkClass, onClick: () => previewing.value = document }, label)
    : h(ULink, { to: fileUrl(document.id), external: true, download: true, class: linkClass }, () => label)
}

const columns = computed<TableColumn<Row>[]>(() => [
  { id: 'name', accessorFn: row => `${row.folder ? 0 : 1}${row.name.toLowerCase()}`, header: sortable(t('common.name')), cell: ({ row }) => nameCell(row.original) },
  {
    id: 'location',
    header: t('documents.location'),
    cell: ({ row }) => {
      const document = row.original.document
      if (document?.taskRef) {
        return h(ULink, { to: taskPath(document.taskRef), class: 'text-muted hover:underline' }, () => document.taskRef)
      }
      return search.value.trim() && document ? h('span', { class: 'text-muted' }, folderPath(document.folderId) || t('documents.root')) : undefined
    }
  },
  {
    id: 'size',
    accessorFn: row => row.document?.versions[0]?.size ?? -1,
    header: sortable(t('documents.size')),
    cell: ({ row }) => row.original.document && h('span', { class: 'text-muted' }, fileSize(row.original.document.versions[0]?.size ?? 0, locale.value))
  },
  {
    id: 'by',
    header: t('documents.uploadedBy'),
    cell: ({ row }) => {
      const name = memberName(row.original.document?.versions[0]?.uploadedById ?? null)
      return name && h(TasksAssignee, { name })
    }
  },
  { accessorKey: 'updatedAt', header: sortable(t('documents.updatedAt')), cell: ({ row }) => h('span', { class: 'text-muted' }, formatDate(row.original.updatedAt)) },
  {
    id: 'version',
    cell: ({ row }) => {
      const count = row.original.document?.versions.length ?? 0
      return count > 1 && h(UBadge, { label: t('documents.versionNumber', { n: count }), color: 'neutral', variant: 'subtle', class: 'cursor-pointer', onClick: () => versionsOf.value = row.original.document! })
    }
  },
  {
    id: 'actions',
    cell: ({ row }) => h(UDropdownMenu, { items: actions(row.original), content: { align: 'end' } }, () => h(UButton, { 'icon': 'i-lucide-ellipsis-vertical', 'color': 'neutral', 'variant': 'ghost', 'size': 'xs', 'aria-label': t('documents.actions') }))
  }
])

function actions(row: Row): DropdownMenuItem[][] {
  const document = row.document
  const read: DropdownMenuItem[] = document
    ? [
        { label: t('documents.download'), icon: 'i-lucide-download', to: fileUrl(document.id), external: true, download: true },
        { label: t('documents.versions'), icon: 'i-lucide-history', onSelect: () => versionsOf.value = document }
      ]
    : []
  if (!canEdit.value) {
    return [read]
  }
  return [
    read,
    [
      ...(document ? [{ label: t('documents.newVersion'), icon: 'i-lucide-upload', onSelect: () => chooseVersion(document) }] : []),
      { label: t('documents.rename'), icon: 'i-lucide-pencil', onSelect: () => openName(row) },
      { label: t('documents.move'), icon: 'i-lucide-folder-input', onSelect: () => openMove(row) }
    ],
    [{ label: t('common.delete'), icon: 'i-lucide-trash', color: 'error', onSelect: () => deleting.value = row }]
  ]
}

const dropped = ref<File[] | null>(null)
watch(dropped, (files) => {
  if (files?.length) {
    dropped.value = null
    run(() => upload(files, { folderId: folderId.value }))
  }
})

const versionTarget = ref<DocumentItem>()
const dialog = useFileDialog({ multiple: false, reset: true })
dialog.onChange((files) => {
  const document = versionTarget.value
  if (document && files?.length) {
    run(() => upload([...files], { documentId: document.id }), t('documents.versionAdded'))
  }
})
function chooseVersion(document: DocumentItem) {
  versionTarget.value = document
  dialog.open()
}

const naming = ref<{ row?: Row } | null>(null)
const name = ref('')
const nameOpen = computed({ get: () => !!naming.value, set: (open) => {
  if (!open) naming.value = null
} })
function openName(row?: Row) {
  name.value = row?.name ?? ''
  naming.value = { row }
}
async function saveName() {
  const row = naming.value?.row
  const value = name.value.trim()
  const saved = await run(() => !row
    ? createFolder({ name: value, parentId: folderId.value })
    : row.folder ? updateFolder(row.id, { name: value }) : update(row.id, { name: value }))
  if (saved) naming.value = null
}

const moving = ref<Row | null>(null)
const moveTo = ref('')
const moveOpen = computed({ get: () => !!moving.value, set: (open) => {
  if (!open) moving.value = null
} })
const moveItems = computed(() => [
  { label: t('documents.root'), value: '' },
  ...folders.value
    .filter(folder => !moving.value?.folder || !ancestors(folder.id).some(ancestor => ancestor.id === moving.value!.id))
    .map(folder => ({ label: folderPath(folder.id), value: folder.id }))
    .sort((a, b) => a.label.localeCompare(b.label))
])
function openMove(row: Row) {
  moveTo.value = (row.folder ? row.folder.parentId : row.document!.folderId) ?? ''
  moving.value = row
}
async function saveMove() {
  const row = moving.value!
  const target = moveTo.value || null
  if (await run(() => row.folder ? updateFolder(row.id, { parentId: target }) : update(row.id, { folderId: target }))) {
    moving.value = null
  }
}

const deleting = ref<Row | null>(null)
const deleteOpen = computed({ get: () => !!deleting.value, set: (open) => {
  if (!open) deleting.value = null
} })
async function confirmDelete() {
  const row = deleting.value!
  if (await run(() => row.folder ? removeFolder(row.id) : remove(row.id))) {
    deleting.value = null
  }
}

const versionsOf = ref<DocumentItem | null>(null)
const versionsOpen = computed({ get: () => !!versionsOf.value, set: (open) => {
  if (!open) versionsOf.value = null
} })
watch(documents, value => versionsOf.value &&= value.find(document => document.id === versionsOf.value!.id) ?? null)

const previewing = ref<DocumentItem | null>(null)
const previewOpen = computed({ get: () => !!previewing.value, set: (open) => {
  if (!open) previewing.value = null
} })
</script>

<template>
  <div class="space-y-4">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <UBreadcrumb :items="breadcrumb" />
      <div class="flex items-center gap-2">
        <UInput
          v-model="search"
          icon="i-lucide-search"
          :placeholder="t('documents.search')"
          class="w-56"
        />
        <UButton
          v-if="canEdit"
          :label="t('documents.newFolder')"
          icon="i-lucide-folder-plus"
          color="neutral"
          variant="outline"
          @click="openName()"
        />
      </div>
    </div>

    <UFileUpload
      v-if="canEdit"
      v-model="dropped"
      multiple
      :preview="false"
      icon="i-lucide-upload"
      :label="t('documents.drop')"
      :description="t('documents.dropHelp')"
      class="min-h-28"
    />

    <UEmpty
      v-if="!rows.length"
      icon="i-lucide-files"
      :title="search ? t('documents.noMatch') : t('documents.empty')"
      :description="search ? undefined : t('documents.emptyHelp')"
    />
    <UTable
      v-else
      v-model:sorting="sorting"
      :data="rows"
      :columns="columns"
    />

    <UModal v-model:open="nameOpen" :title="naming?.row ? t('documents.rename') : t('documents.newFolder')">
      <template #body>
        <form class="flex items-end gap-2" @submit.prevent="saveName">
          <UFormField :label="t('common.name')" class="flex-1">
            <UInput v-model="name" class="w-full" autofocus />
          </UFormField>
          <UButton type="submit" :label="t('common.save')" :disabled="!name.trim()" />
        </form>
      </template>
    </UModal>

    <UModal v-model:open="moveOpen" :title="t('documents.moveTitle', { name: moving?.name ?? '' })">
      <template #body>
        <form class="flex items-end gap-2" @submit.prevent="saveMove">
          <UFormField :label="t('documents.folder')" class="flex-1">
            <USelectMenu
              v-model="moveTo"
              :items="moveItems"
              value-key="value"
              class="w-full"
            />
          </UFormField>
          <UButton type="submit" :label="t('documents.move')" />
        </form>
      </template>
    </UModal>

    <UModal
      v-model:open="deleteOpen"
      :title="t('documents.deleteTitle', { name: deleting?.name ?? '' })"
      :description="deleting?.folder ? t('documents.deleteFolderHelp') : t('documents.deleteHelp')"
    >
      <template #footer>
        <div class="flex w-full justify-end gap-2">
          <UButton
            :label="t('common.cancel')"
            color="neutral"
            variant="ghost"
            @click="deleteOpen = false"
          />
          <UButton :label="t('common.delete')" color="error" @click="confirmDelete" />
        </div>
      </template>
    </UModal>

    <UModal v-model:open="versionsOpen" :title="t('documents.versionsOf', { name: versionsOf?.name ?? '' })">
      <template #body>
        <ul v-if="versionsOf" role="list" class="divide-y divide-default text-sm">
          <li v-for="version in versionsOf.versions" :key="version.id" class="flex items-center gap-3 py-2">
            <UBadge :label="t('documents.versionNumber', { n: version.number })" color="neutral" variant="subtle" />
            <span class="text-muted">{{ formatDate(version.createdAt) }}</span>
            <span class="text-muted">{{ fileSize(version.size, locale) }}</span>
            <TasksAssignee v-if="memberName(version.uploadedById)" :name="memberName(version.uploadedById)!" />
            <UButton
              :to="fileUrl(versionsOf.id, version.id)"
              external
              download
              icon="i-lucide-download"
              size="xs"
              color="neutral"
              variant="ghost"
              :aria-label="t('documents.download')"
              class="ms-auto"
            />
          </li>
        </ul>
      </template>
    </UModal>

    <UModal v-model:open="previewOpen" :title="previewing?.name" :ui="{ content: 'sm:max-w-4xl' }">
      <template #body>
        <img
          v-if="previewing"
          :src="fileUrl(previewing.id)"
          :alt="previewing.name"
          class="mx-auto max-h-[70vh]"
        >
      </template>
      <template #footer>
        <UButton
          v-if="previewing"
          :label="t('documents.download')"
          icon="i-lucide-download"
          :to="fileUrl(previewing.id)"
          external
          download
          class="ms-auto"
        />
      </template>
    </UModal>
  </div>
</template>
