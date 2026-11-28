<script setup lang="ts">
import type { FormSubmitEvent } from '@nuxt/ui'
import { createEpicSchema, epicStatuses, type CreateEpicInput, type EpicStatus } from '#shared/schemas/epics'

defineOptions({ inheritAttrs: false })

const props = defineProps<{
  project: ProjectItem
  tasks: TaskItem[]
  update: (task: TaskItem, changes: TaskChanges) => Promise<void>
}>()

const { t } = useI18n()
const toast = useToast()
const route = useRoute()
const router = useRouter()
const { canEdit, canManage } = usePermissions()
const { epics, create, update, remove } = useEpics(() => props.project.id)
const { labels } = useLabels()

const statusColors: Record<EpicStatus, 'neutral' | 'info' | 'success' | 'error'> = { planned: 'neutral', in_progress: 'info', done: 'success', canceled: 'error' }
const statusItems = epicStatuses.map(value => ({ label: t(`epics.status.${value}`), value }))
const groupBy = ref<'status' | 'label'>('status')
const groupItems = computed(() => [
  { label: t('epics.groupBy.status'), value: 'status' },
  { label: t('epics.groupBy.label'), value: 'label' }
])
const labelItems = computed(() => labels.value.map(label => ({ label: label.name, chip: { color: label.color }, value: label.id })))

type Column = { key: string, title: string, color: 'neutral' | 'info' | 'success' | 'error' | LabelItem['color'], epics: EpicItem[] }

/** By label, an epic with several labels shows in each of their columns. */
const columns = computed<Column[]>(() => {
  if (groupBy.value === 'status') {
    return epicStatuses.map(status => ({ key: status, title: t(`epics.status.${status}`), color: statusColors[status], epics: epics.value.filter(epic => epic.status === status) }))
  }
  const byLabel = labels.value
    .map(label => ({ key: label.id, title: label.name, color: label.color, epics: epics.value.filter(epic => epic.labelIds.includes(label.id)) }))
    .filter(column => column.epics.length)
  const unlabeled = epics.value.filter(epic => !epic.labelIds.some(id => labels.value.some(label => label.id === id)))
  return [...byLabel, ...(unlabeled.length ? [{ key: 'none', title: t('epics.noLabel'), color: 'neutral' as const, epics: unlabeled }] : [])]
})

function epicLabels(epic: EpicItem) {
  return labels.value.filter(label => epic.labelIds.includes(label.id))
}

function parentTitle(epic: EpicItem) {
  return epics.value.find(parent => parent.id === epic.parentId)?.title
}

function percent(epic: EpicItem) {
  return epic.progress.total ? Math.round(100 * epic.progress.done / epic.progress.total) : 0
}

async function run(action: () => Promise<unknown>) {
  try {
    await action()
    return true
  } catch (error) {
    toast.add({ title: errorMessage(error), color: 'error' })
    return false
  }
}

const createOpen = ref(false)
const createState = reactive<CreateEpicInput>({ projectId: props.project.id, title: '', description: '', status: 'planned', parentId: null, labelIds: [] })

function openCreate(parentId: string | null = null) {
  Object.assign(createState, { projectId: props.project.id, title: '', description: '', status: 'planned', parentId, labelIds: [] })
  createOpen.value = true
}

async function onCreate(event: FormSubmitEvent<CreateEpicInput>) {
  if (await run(() => create(event.data))) {
    createOpen.value = false
  }
}

const openId = computed({
  get: () => typeof route.query.epic === 'string' ? route.query.epic : undefined,
  set: id => router.replace({ query: { ...route.query, epic: id } })
})
const { epic: detail } = useEpic(openId)

const parentItems = computed(() => [
  { label: t('epics.noParent'), value: null },
  ...epics.value.filter(epic => epic.id !== openId.value).map(epic => ({ label: epic.title, value: epic.id }))
])
const childEpics = computed(() => epics.value.filter(epic => epic.parentId === openId.value))
const taskCandidates = computed(() => props.tasks
  .filter(task => task.epicId !== openId.value)
  .map(task => ({ label: `${task.ref} ${task.title}`, value: task.id })))
const newTaskId = ref<string>()

async function attachTask(epicId: string | null, taskId?: string) {
  const task = props.tasks.find(item => item.id === taskId)
  if (task) {
    await run(() => props.update(task, { epicId }))
  }
  newTaskId.value = undefined
}

async function onDelete(id: string) {
  if (await run(() => remove(id))) {
    openId.value = undefined
  }
}
</script>

<template>
  <div class="space-y-4">
    <UEmpty
      v-if="!epics.length"
      icon="i-lucide-layers"
      :title="t('epics.empty')"
      :description="t('epics.emptyHelp')"
      :actions="canEdit ? [{ label: t('epics.new'), icon: 'i-lucide-plus', onClick: () => openCreate() }] : undefined"
    />
    <div v-else class="space-y-4">
      <div class="flex items-center justify-between gap-2">
        <UTabs
          v-model="groupBy"
          :items="groupItems"
          :content="false"
          size="xs"
          class="w-fit"
        />
        <UButton
          v-if="canEdit"
          :label="t('epics.new')"
          icon="i-lucide-plus"
          color="neutral"
          variant="outline"
          @click="openCreate()"
        />
      </div>
      <div class="grid gap-4 sm:grid-cols-2 xl:grid-cols-4 items-start">
        <section v-for="column in columns" :key="column.key" class="flex flex-col gap-2">
          <h2 class="flex items-center gap-2 text-sm font-medium text-highlighted">
            <UBadge :color="column.color" variant="subtle" :label="column.title" />
            <span class="text-muted">{{ column.epics.length }}</span>
          </h2>
          <UCard
            v-for="epic in column.epics"
            :key="epic.id"
            class="cursor-pointer hover:bg-elevated/50"
            :ui="{ body: 'p-3 sm:p-3 space-y-2' }"
            @click="openId = epic.id"
          >
            <p v-if="parentTitle(epic)" class="text-xs text-muted truncate">
              {{ parentTitle(epic) }}
            </p>
            <p class="text-sm font-medium text-highlighted">
              {{ epic.title }}
            </p>
            <div v-if="epicLabels(epic).length" class="flex flex-wrap gap-1">
              <UBadge
                v-for="label in epicLabels(epic)"
                :key="label.id"
                :label="label.name"
                :color="label.color"
                variant="subtle"
                size="sm"
              />
            </div>
            <UProgress :model-value="percent(epic)" size="sm" />
            <p class="text-xs text-muted">
              {{ t('epics.progress', { done: epic.progress.done, total: epic.progress.total }) }}
              <template v-if="epic.children">
                · {{ t('epics.children', epic.children) }}
              </template>
            </p>
          </UCard>
        </section>
      </div>
    </div>

    <UModal v-model:open="createOpen" :title="t('epics.new')">
      <template #body>
        <UForm
          :schema="createEpicSchema"
          :state="createState"
          class="space-y-4"
          @submit="onCreate"
        >
          <UFormField :label="t('epics.fields.title')" name="title">
            <UInput v-model="createState.title" class="w-full" autofocus />
          </UFormField>
          <UFormField :label="t('epics.fields.parent')" name="parentId">
            <USelect v-model="createState.parentId" :items="parentItems" class="w-full" />
          </UFormField>
          <UFormField :label="t('epics.fields.labels')" name="labelIds">
            <USelect
              v-model="createState.labelIds"
              :items="labelItems"
              icon="i-lucide-tag"
              multiple
              :placeholder="t('epics.noLabel')"
              class="w-full"
            />
          </UFormField>
          <UFormField :label="t('epics.fields.description')" name="description">
            <UTextarea v-model="createState.description" :rows="4" class="w-full" />
          </UFormField>
          <UButton type="submit" :label="t('epics.create')" />
        </UForm>
      </template>
    </UModal>

    <USlideover
      :open="!!openId"
      :title="detail?.title ?? ''"
      @update:open="value => !value && (openId = undefined)"
    >
      <template #body>
        <div v-if="detail" class="space-y-6">
          <div class="grid grid-cols-2 gap-3">
            <UFormField :label="t('epics.fields.status')">
              <USelect
                :model-value="detail.status"
                :items="statusItems"
                :disabled="!canEdit"
                class="w-full"
                @update:model-value="status => run(() => update(detail!.id, { status }))"
              />
            </UFormField>
            <UFormField :label="t('epics.fields.parent')">
              <USelect
                :model-value="detail.parentId"
                :items="parentItems"
                :disabled="!canEdit"
                class="w-full"
                @update:model-value="parentId => run(() => update(detail!.id, { parentId }))"
              />
            </UFormField>
            <UFormField :label="t('epics.fields.labels')" class="col-span-2">
              <USelect
                :model-value="detail.labelIds"
                :items="labelItems"
                icon="i-lucide-tag"
                multiple
                :placeholder="t('epics.noLabel')"
                :disabled="!canEdit"
                class="w-full"
                @update:model-value="labelIds => run(() => update(detail!.id, { labelIds }))"
              />
            </UFormField>
          </div>

          <div class="space-y-1">
            <UProgress :model-value="percent(detail)" />
            <p class="text-sm text-muted">
              {{ t('epics.progress', { done: detail.progress.done, total: detail.progress.total }) }}
            </p>
          </div>

          <p v-if="detail.description" class="text-sm whitespace-pre-line">
            {{ detail.description }}
          </p>

          <section class="space-y-2">
            <div class="flex items-center justify-between">
              <h3 class="text-sm font-medium text-highlighted">
                {{ t('epics.subEpics') }}
              </h3>
              <UButton
                v-if="canEdit"
                :label="t('epics.addSubEpic')"
                icon="i-lucide-plus"
                size="xs"
                variant="ghost"
                @click="openCreate(detail.id)"
              />
            </div>
            <p v-if="!childEpics.length" class="text-sm text-muted">
              {{ t('epics.noSubEpic') }}
            </p>
            <ul v-else class="space-y-1">
              <li v-for="child in childEpics" :key="child.id">
                <UButton
                  :label="child.title"
                  variant="link"
                  color="neutral"
                  class="p-0"
                  @click="openId = child.id"
                />
              </li>
            </ul>
          </section>

          <section class="space-y-2">
            <h3 class="text-sm font-medium text-highlighted">
              {{ t('epics.tasks') }}
            </h3>
            <div v-if="canEdit" class="flex gap-2">
              <USelectMenu
                v-model="newTaskId"
                :items="taskCandidates"
                value-key="value"
                :placeholder="t('epics.pickTask')"
                class="flex-1"
                @update:model-value="taskId => attachTask(detail!.id, taskId)"
              />
            </div>
            <p v-if="!detail.tasks.length" class="text-sm text-muted">
              {{ t('epics.noTask') }}
            </p>
            <ul v-else class="divide-y divide-default">
              <li v-for="task in detail.tasks" :key="task.id" class="flex items-center justify-between gap-2 py-2">
                <NuxtLink :to="taskPath(task.ref)" class="text-sm min-w-0 truncate">
                  <span class="text-muted">{{ task.ref }}</span>
                  {{ task.title }}
                </NuxtLink>
                <div class="flex items-center gap-1 shrink-0">
                  <UBadge :label="statusMeta[task.status].label" variant="subtle" size="sm" />
                  <UButton
                    v-if="canEdit"
                    icon="i-lucide-x"
                    color="neutral"
                    variant="ghost"
                    size="xs"
                    :aria-label="t('epics.removeTask')"
                    @click="attachTask(null, task.id)"
                  />
                </div>
              </li>
            </ul>
          </section>
        </div>
      </template>
      <template v-if="canManage && detail" #footer>
        <UButton
          :label="t('epics.delete')"
          icon="i-lucide-trash"
          color="error"
          variant="ghost"
          @click="onDelete(detail.id)"
        />
      </template>
    </USlideover>
  </div>
</template>
