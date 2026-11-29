<script setup lang="ts">
import type { BreadcrumbItem } from '@nuxt/ui'
import type { CreateTaskInput, TaskPriority, TaskRecurrence, TaskStatus } from '#shared/schemas/tasks'

defineOptions({ inheritAttrs: false })

const props = defineProps<{
  project: ProjectItem
  tasks: TaskItem[]
  members: MemberItem[]
  labels: LabelItem[]
  planning: { milestones: MilestoneItem[], cycles?: CycleItem[], releases?: ReleaseItem[] }
  update: (task: TaskItem, changes: TaskChanges) => Promise<void>
}>()
const emit = defineEmits<{ create: [defaults: Partial<CreateTaskInput>] }>()

const route = useRoute()
const toast = useToast()
const { t, locale } = useI18n()
const { canEdit } = usePermissions()
const { epics } = useEpics(() => props.project.id)

const taskRef = computed(() => `${props.project.key}-${route.params.number}`)
const task = computed(() => props.tasks.find(item => item.ref === taskRef.value))
const parent = computed(() => props.tasks.find(item => item.id === task.value?.parentId))

const { status, remove } = useTasks(() => props.project.id)
const { tasks: workspaceTasks } = useTasks('all')
const { items: gitlabItems } = useTaskGitlab(() => task.value?.id)

const { focus, start: startFocus } = useFocus()
const { run } = useToastAction()
const canFocus = computed(() => task.value && task.value.status !== 'done' && task.value.status !== 'canceled')

async function focusTask() {
  const id = task.value?.id
  if (id && (focus.value?.taskId === id || await run(() => startFocus(id)))) {
    await navigateTo('/focus')
  }
}

const { record } = useFavorites()
watch(() => task.value?.id, (id) => {
  if (id && import.meta.client) record({ kind: 'task', itemId: id }).catch(() => {})
}, { immediate: true })

useSeoMeta({ title: () => task.value ? `${task.value.ref} ${task.value.title}` : taskRef.value })

const breadcrumb = computed<BreadcrumbItem[]>(() => [
  { label: props.project.name, to: `/projects/${props.project.key}` },
  ...(parent.value ? [{ label: parent.value.ref, to: taskPath(parent.value.ref) }] : []),
  { label: taskRef.value }
])

const blockerItems = computed(() => workspaceTasks.value
  .filter(item => item.id !== task.value?.id)
  .map(item => ({ label: `${item.ref} ${item.title}`, value: item.id })))

const title = ref('')
const description = ref('')
const editingDescription = ref(false)
watch(task, (value) => {
  title.value = value?.title ?? ''
  if (!editingDescription.value) {
    description.value = value?.description ?? ''
  }
}, { immediate: true })

function save(changes: TaskChanges) {
  if (task.value) {
    props.update(task.value, changes)
  }
}

async function saveDescription() {
  await save({ description: description.value })
  editingDescription.value = false
}

function cancelDescription() {
  description.value = task.value?.description ?? ''
  editingDescription.value = false
}

const openField = ref<'status' | 'priority' | 'assigneeId' | 'dueDate' | 'labelIds'>()
const titleInput = useTemplateRef('titleInput')
const { user } = useUserSession()

function focusTitle() {
  titleInput.value?.inputRef?.focus()
  titleInput.value?.inputRef?.select()
}

// A list or the board opens the task with ?edit=title to rename it.
watch([task, () => route.query.edit], ([value, edit]) => {
  if (value && edit === 'title' && import.meta.client) {
    nextTick(focusTitle)
    navigateTo({ query: { ...route.query, edit: undefined } }, { replace: true })
  }
}, { immediate: true })

useShortcuts('shortcuts.groups.task', () => [
  ...(task.value && canEdit.value
    ? [
        { keys: 'e', label: 'shortcuts.editTitle', run: focusTitle },
        { keys: 'a', label: 'shortcuts.assign', run: () => openField.value = 'assigneeId' },
        { keys: 'i', label: 'shortcuts.assignMe', run: () => user.value && save({ assigneeId: user.value.id }) },
        { keys: 's', label: 'shortcuts.status', run: () => openField.value = 'status' },
        { keys: 'p', label: 'shortcuts.priority', run: () => openField.value = 'priority' },
        { keys: 'l', label: 'shortcuts.labels', run: () => openField.value = 'labelIds' },
        { keys: 'd', label: 'shortcuts.dueDate', run: () => openField.value = 'dueDate' },
        { keys: 'm', label: 'shortcuts.comment', run: focusComment }
      ]
    : []),
  ...(canFocus.value ? [{ keys: 'f', label: 'shortcuts.focus', run: focusTask }] : [])
])

function focusComment() {
  const editor = document.querySelector<HTMLElement>('#task-comment [contenteditable]')
  editor?.scrollIntoView({ block: 'center' })
  editor?.focus()
}

async function removeTask() {
  if (!task.value) {
    return
  }
  try {
    await remove(task.value.id)
    await navigateTo(`/projects/${props.project.key}`)
  } catch (error) {
    toast.add({ title: errorMessage(error), color: 'error' })
  }
}
</script>

<template>
  <UEmpty
    v-if="!task"
    :icon="status === 'pending' ? 'i-lucide-loader' : 'i-lucide-file-x'"
    :title="status === 'pending' ? t('tasks.loading') : t('tasks.notFound')"
  />
  <div v-else class="grid gap-8 lg:-my-6 lg:-me-6 lg:min-h-0 lg:flex-1 lg:grid-cols-[minmax(0,1fr)_20rem] lg:gap-0">
    <div class="min-w-0 space-y-8 lg:overflow-y-auto lg:pe-6 lg:pb-6">
      <div class="sticky -top-4 z-10 -mb-2 flex items-center justify-between gap-2 bg-default py-2 sm:-top-6 lg:top-0 lg:pt-6">
        <UBreadcrumb :items="breadcrumb" />
        <div class="flex items-center gap-1">
          <UButton
            v-if="canFocus"
            :label="t('focus.action')"
            icon="i-lucide-crosshair"
            size="sm"
            color="neutral"
            variant="ghost"
            @click="focusTask"
          />
          <FavoritesButton kind="task" :item-id="task.id" size="sm" />
        </div>
      </div>
      <div class="space-y-2">
        <UInput
          ref="titleInput"
          v-model="title"
          size="xl"
          variant="ghost"
          class="w-full"
          :ui="{ base: 'font-display text-3xl font-semibold px-0' }"
          :disabled="!canEdit"
          @change="title.trim() && title !== task.title && save({ title: title.trim() })"
        />
        <div class="flex items-center gap-2 text-sm text-muted">
          <TasksStatusBadge :status="task.status" />
          <TasksPriorityBadge v-if="task.priority !== 'none'" :priority="task.priority" />
          <span>{{ t('tasks.createdOn', { date: new Date(task.createdAt).toLocaleDateString(locale) }) }}</span>
        </div>
      </div>

      <section class="space-y-2">
        <div class="flex items-center justify-between">
          <h2 class="font-display text-lg font-semibold text-highlighted">
            {{ t('tasks.fields.description') }}
          </h2>
          <UButton
            v-if="canEdit && !editingDescription"
            :label="t('common.edit')"
            icon="i-lucide-pencil"
            size="xs"
            color="neutral"
            variant="ghost"
            @click="editingDescription = true"
          />
        </div>
        <template v-if="editingDescription">
          <TasksEditor v-model="description" :placeholder="t('tasks.describe')" />
          <div class="flex gap-2">
            <UButton :label="t('common.save')" size="sm" @click="saveDescription" />
            <UButton
              :label="t('common.cancel')"
              size="sm"
              color="neutral"
              variant="ghost"
              @click="cancelDescription"
            />
          </div>
        </template>
        <TasksMarkdown v-else-if="task.description" :value="task.description" />
        <p v-else class="text-sm text-muted">
          {{ t('tasks.noDescription') }}
        </p>
      </section>

      <TasksGitlab v-if="gitlabItems.length" :items="gitlabItems" />

      <TasksSubtasks
        v-if="!task.parentId"
        :task="task"
        :tasks="tasks"
        @create="defaults => emit('create', defaults)"
      />

      <TasksDependencies :task="task" />

      <TasksApprovals :task="task" @override="save({ status: 'done', overrideApproval: true })" />

      <TasksTimeline :task="task" />
    </div>

    <aside class="space-y-6 lg:overflow-y-auto lg:border-s lg:border-default lg:p-6">
      <TasksFields
        v-model:open-field="openField"
        :status="task.status"
        :priority="task.priority"
        :assignee-id="task.assigneeId"
        :due-date="task.dueDate"
        :recurrence="task.recurrence"
        :label-ids="task.labelIds"
        :milestone-id="task.milestoneId"
        :cycle-id="task.cycleId"
        :release-ids="task.releaseIds"
        :epic-id="task.epicId"
        :members="members"
        :labels="labels"
        :planning="planning"
        :epics="epics"
        :class="{ 'pointer-events-none opacity-75': !canEdit }"
        @update:status="(status: TaskStatus) => save({ status })"
        @update:priority="(priority: TaskPriority) => save({ priority })"
        @update:assignee-id="(assigneeId: string | null) => save({ assigneeId })"
        @update:due-date="(dueDate: string | null) => save({ dueDate })"
        @update:recurrence="(recurrence: TaskRecurrence | null) => save({ recurrence })"
        @update:label-ids="(labelIds: string[]) => save({ labelIds })"
        @update:milestone-id="(milestoneId: string | null) => save({ milestoneId })"
        @update:cycle-id="(cycleId: string | null) => save({ cycleId })"
        @update:release-ids="(releaseIds: string[]) => save({ releaseIds })"
        @update:epic-id="(epicId: string | null) => save({ epicId })"
      />

      <UFormField :label="t('tasks.dependencies.blockedBy')">
        <USelectMenu
          :model-value="task.blockedBy.map(blocker => blocker.id)"
          :items="blockerItems"
          value-key="value"
          multiple
          :placeholder="t('tasks.dependencies.none')"
          class="w-full"
          :disabled="!canEdit"
          @update:model-value="(blockedByIds: string[]) => save({ blockedByIds })"
        />
      </UFormField>

      <UFormField v-if="task.parentId && canEdit" :label="t('tasks.parent')">
        <UButton
          :label="t('tasks.detach')"
          icon="i-lucide-unlink"
          size="sm"
          color="neutral"
          variant="outline"
          @click="save({ parentId: null })"
        />
      </UFormField>

      <TasksGitlabIssue :task-id="task.id" />

      <TasksRelations :task-id="task.id" />

      <TasksReminders :task-id="task.id" />

      <UButton
        v-if="canEdit"
        :label="t('tasks.delete')"
        color="error"
        variant="ghost"
        icon="i-lucide-trash"
        @click="removeTask"
      />
    </aside>
  </div>
</template>
