<script setup lang="ts">
import type { DropdownMenuItem } from '@nuxt/ui'
import type { TableLayout } from '#shared/schemas/layouts'
import type { ViewDisplay, ViewFilter, ViewSort } from '#shared/schemas/planning'

/** Saved views of a task list: of a project, or of every project when projectId is null. The open view is in the URL, `?view=ID`. */
const props = defineProps<{ projectId: string | null }>()
const filter = defineModel<ViewFilter>('filter', { required: true })
const sort = defineModel<ViewSort | null>('sort', { required: true })
const layout = defineModel<TableLayout | null>('layout', { required: true })
const display = defineModel<ViewDisplay>('display', { required: true })

const { t } = useI18n()
const toast = useToast()
const route = useRoute()
const router = useRouter()
const { copy } = useClipboard()
const { canEdit } = usePermissions()
const { run, busy } = useToastAction()
const { of, create, update, remove } = useSavedFilters()
const { layout: ownLayout } = useTableLayout(() => props.projectId ?? 'all')

const views = computed(() => of(props.projectId))
const active = computed(() => views.value.find(view => view.id === route.query.view))

function open(id: string | undefined) {
  return router.replace({ query: { ...route.query, view: id } })
}

// Like the table layout, the view is applied once mounted: the server renders the default list, so hydration matches.
const mounted = useMounted()
let applied: string | undefined
watch([active, mounted], ([view]) => {
  if (!mounted.value || view?.id === applied) return
  applied = view?.id
  layout.value = view?.layout ?? null
  if (!view) return
  filter.value = structuredClone(toRaw(view.filter))
  sort.value = view.sort
  display.value = view.display
}, { immediate: true })

function compact(value: ViewFilter): ViewFilter {
  return Object.fromEntries(Object.entries(value).filter(([, v]) => Array.isArray(v) ? v.length : v !== undefined && v !== '' && v !== false))
}

/** JSON with sorted keys: the database does not keep the key order. */
function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`
  if (value && typeof value === 'object') return `{${Object.keys(value).sort().map(key => `${key}:${stable((value as Record<string, unknown>)[key])}`).join(',')}}`
  return JSON.stringify(value ?? null)
}

const current = computed(() => ({ filter: compact(filter.value), sort: sort.value, layout: layout.value ?? ownLayout.value, display: display.value }))
const changed = computed(() => {
  const view = active.value
  if (!view || !mounted.value) return false
  const saved = { filter: compact(view.filter), sort: view.sort, layout: view.layout ?? ownLayout.value, display: view.display }
  return stable(saved) !== stable(current.value)
})

const form = reactive({ open: false, id: undefined as string | undefined, name: '', shared: false })

function edit(view?: { id: string, name: string, scope: string }) {
  Object.assign(form, { open: true, id: view?.id, name: view?.name ?? '', shared: view?.scope === 'shared' })
}

async function submit() {
  const scope = form.shared ? 'shared' : 'personal'
  const done = await run(async () => {
    if (form.id) {
      await update(form.id, { name: form.name, scope })
    } else {
      const view = await create({ projectId: props.projectId, name: form.name, scope, ...current.value })
      await open(view.id)
    }
  })
  if (done) form.open = false
}

async function deleteView() {
  const id = form.id!
  const done = await run(async () => {
    await remove(id)
    if (active.value?.id === id) await open(undefined)
  })
  if (done) form.open = false
}

function copyLink() {
  copy(new URL(route.fullPath, window.location.origin).toString())
  toast.add({ title: t('views.linkCopied'), color: 'success' })
}

function viewItems(label: string, list: SavedFilterItem[]): DropdownMenuItem[] {
  return list.length
    ? [{ type: 'label', label }, ...list.map(view => ({
        label: view.name,
        icon: view.id === active.value?.id ? 'i-lucide-check' : view.scope === 'shared' ? 'i-lucide-users' : 'i-lucide-bookmark',
        slot: 'view' as const,
        id: view.id,
        onSelect: () => open(view.id)
      }))]
    : []
}

const items = computed<DropdownMenuItem[][]>(() => {
  const view = active.value
  return [
    [...viewItems(t('views.personal'), views.value.filter(v => v.scope === 'personal')), ...viewItems(t('views.shared'), views.value.filter(v => v.scope === 'shared'))],
    [
      ...view?.editable && changed.value ? [{ label: t('views.saveChanges'), icon: 'i-lucide-save', onSelect: () => run(() => update(view.id, current.value), t('views.saved')) }] : [],
      { label: t('views.saveAs'), icon: 'i-lucide-bookmark-plus', onSelect: () => edit() },
      ...view?.editable ? [{ label: t('views.edit'), icon: 'i-lucide-pencil', onSelect: () => edit(view) }] : [],
      ...view ? [{ label: t('views.copyLink'), icon: 'i-lucide-link', onSelect: copyLink }, { label: t('views.close'), icon: 'i-lucide-x', onSelect: () => open(undefined) }] : []
    ]
  ].filter(group => group.length)
})
</script>

<template>
  <div class="flex items-center gap-1.5">
    <UBadge
      v-if="changed"
      :label="t('views.changed')"
      color="warning"
      variant="subtle"
    />
    <UDropdownMenu :items="items" :content="{ align: 'end' }">
      <UButton
        :label="active?.name ?? t('views.title')"
        :icon="active?.scope === 'shared' ? 'i-lucide-users' : 'i-lucide-bookmark'"
        color="neutral"
        :variant="active ? 'soft' : 'outline'"
        trailing-icon="i-lucide-chevron-down"
      />
      <template #view-trailing="{ item }">
        <FavoritesButton kind="saved_filter" :item-id="(item as { id: string }).id" size="xs" />
      </template>
    </UDropdownMenu>

    <UModal v-model:open="form.open" :title="form.id ? t('views.edit') : t('views.saveAs')">
      <template #body>
        <form class="space-y-4" @submit.prevent="submit">
          <UFormField :label="t('common.name')">
            <UInput v-model="form.name" class="w-full" autofocus />
          </UFormField>
          <USwitch
            v-if="canEdit"
            v-model="form.shared"
            :label="t('views.shareWithWorkspace')"
            :description="t('views.shareHint')"
          />
          <div class="flex justify-between gap-2">
            <UButton
              v-if="form.id"
              :label="t('common.delete')"
              icon="i-lucide-trash"
              color="error"
              variant="ghost"
              :loading="busy"
              @click="deleteView"
            />
            <UButton
              type="submit"
              :label="t('common.save')"
              :disabled="!form.name.trim()"
              :loading="busy"
              class="ms-auto"
            />
          </div>
        </form>
      </template>
    </UModal>
  </div>
</template>
