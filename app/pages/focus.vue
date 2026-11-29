<script setup lang="ts">
import type { DropdownMenuItem } from '@nuxt/ui'
import type { TaskStatus } from '#shared/schemas/tasks'

definePageMeta({ sidebar: false })

const { t } = useI18n()
const toast = useToast()
const { user } = useUserSession()
const { canEdit } = usePermissions()
const { run } = useToastAction()
const { focus, status: focusStatus, start, leave } = useFocus()
const { tasks, update } = useTasks(() => focus.value?.projectId)
const { tasks: workspaceTasks } = useTasks('all')
const { items: gitlabItems, openMergeRequest } = useTaskGitlab(() => focus.value?.taskId)

useSeoMeta({ title: () => focus.value ? `${t('focus.title')} · ${focus.value.ref}` : t('focus.title') })

const finished: TaskStatus[] = ['done', 'canceled']
const task = computed(() => tasks.value.find(item => item.id === focus.value?.taskId))
const subtasks = computed(() => tasks.value.filter(item => item.parentId === focus.value?.taskId))
const doneSubtasks = computed(() => subtasks.value.filter(item => item.status === 'done').length)
const checkout = computed(() => openMergeRequest.value?.ref ? `git checkout ${openMergeRequest.value.ref}` : null)

const myTasks = computed(() => workspaceTasks.value
  .filter(item => item.assigneeId === user.value?.id && !finished.includes(item.status) && item.id !== focus.value?.taskId)
  .map(item => ({ label: `${item.ref} ${item.title}`, value: item.id })))

function setStatus(status: TaskStatus) {
  if (task.value) {
    return update(task.value, { status })
  }
}

async function leaveWith(status?: TaskStatus) {
  if (status) {
    await setStatus(status)
  }
  await run(leave)
}

const leaveItems = computed<DropdownMenuItem[]>(() => [
  { label: t('focus.leave.keep'), icon: 'i-lucide-log-out', onSelect: () => leaveWith() },
  ...(canEdit.value
    ? [
        { label: t('focus.leave.review'), icon: statusMeta.in_review.icon, onSelect: () => leaveWith('in_review') },
        { label: t('focus.leave.pause'), icon: statusMeta.todo.icon, onSelect: () => leaveWith('todo') }
      ]
    : [])
])

async function copyCheckout() {
  if (!checkout.value) return
  await navigator.clipboard.writeText(checkout.value)
  toast.add({ title: t('focus.copied'), color: 'success' })
}

useShortcuts('shortcuts.groups.focus', () => task.value && canEdit.value
  ? [
      { keys: 'x', label: 'shortcuts.markDone', run: () => setStatus('done') },
      ...(openMergeRequest.value ? [{ keys: 'o', label: 'shortcuts.openMergeRequest', run: () => window.open(openMergeRequest.value!.url, '_blank') }] : [])
    ]
  : [])
</script>

<template>
  <UDashboardPanel id="focus">
    <template #header>
      <UDashboardNavbar :title="t('focus.title')" :toggle="false">
        <template #leading>
          <UButton
            icon="i-lucide-arrow-left"
            color="neutral"
            variant="ghost"
            :to="focus ? taskPath(focus.ref) : '/'"
            :aria-label="t('focus.back')"
          />
        </template>
        <template #right>
          <USelectMenu
            :items="myTasks"
            value-key="value"
            icon="i-lucide-arrow-left-right"
            :placeholder="t('focus.switch')"
            :search-input="{ placeholder: t('focus.search') }"
            class="w-36 sm:w-64"
            @update:model-value="(taskId: string) => run(() => start(taskId))"
          />
          <UDropdownMenu v-if="focus" :items="leaveItems">
            <UButton
              :label="t('focus.leave.label')"
              icon="i-lucide-log-out"
              color="neutral"
              variant="outline"
            />
          </UDropdownMenu>
        </template>
      </UDashboardNavbar>
    </template>

    <template #body>
      <UEmpty
        v-if="!focus"
        :icon="focusStatus === 'pending' ? 'i-lucide-loader' : 'i-lucide-crosshair'"
        :title="t('focus.empty.title')"
        :description="t('focus.empty.description')"
      />
      <UEmpty v-else-if="!task" icon="i-lucide-loader" :title="t('tasks.loading')" />
      <div v-else class="mx-auto w-full max-w-3xl space-y-8">
        <div class="space-y-3">
          <div class="flex flex-wrap items-center gap-2 text-sm text-muted">
            <ULink :to="taskPath(task.ref)">
              {{ task.ref }}
            </ULink>
            <TasksStatusBadge :status="task.status" />
            <TasksPriorityBadge v-if="task.priority !== 'none'" :priority="task.priority" />
          </div>
          <h1 class="font-display text-2xl font-semibold text-highlighted sm:text-3xl">
            {{ task.title }}
          </h1>
          <div class="flex flex-wrap gap-2">
            <UButton
              v-if="canEdit && (task.status === 'backlog' || task.status === 'todo')"
              :label="t('focus.start')"
              :icon="statusMeta.in_progress.icon"
              color="neutral"
              variant="outline"
              @click="setStatus('in_progress')"
            />
            <UButton
              v-if="canEdit"
              :label="t('focus.done')"
              :icon="statusMeta.done.icon"
              color="success"
              @click="setStatus('done')"
            />
            <UButton
              v-if="openMergeRequest"
              :label="t('focus.openMergeRequest')"
              icon="i-lucide-git-pull-request"
              color="neutral"
              variant="outline"
              :to="openMergeRequest.url"
              target="_blank"
            />
          </div>
        </div>

        <UFormField v-if="checkout" :label="t('focus.branch')">
          <UInput
            :model-value="checkout"
            readonly
            class="w-full"
            :ui="{ base: 'font-mono text-sm' }"
          >
            <template #trailing>
              <UButton
                icon="i-lucide-copy"
                size="sm"
                color="neutral"
                variant="link"
                :aria-label="t('focus.copy')"
                @click="copyCheckout"
              />
            </template>
          </UInput>
        </UFormField>

        <TasksGitlab v-if="gitlabItems.length" :items="gitlabItems" />

        <section v-if="subtasks.length" class="space-y-2">
          <h2 class="font-display text-lg font-semibold text-highlighted">
            {{ t('tasks.subtasks.title') }}
            <span class="font-normal text-muted">{{ doneSubtasks }}/{{ subtasks.length }}</span>
          </h2>
          <ul role="list" class="divide-y divide-default rounded-md border border-default">
            <li v-for="subtask in subtasks" :key="subtask.id" class="px-3 py-2">
              <UCheckbox
                :model-value="subtask.status === 'done'"
                :label="subtask.title"
                :disabled="!canEdit"
                :ui="{ label: subtask.status === 'done' ? 'line-through text-muted' : undefined }"
                @update:model-value="(checked: boolean | 'indeterminate') => update(subtask, { status: checked === true ? 'done' : 'todo' })"
              />
            </li>
          </ul>
        </section>

        <section class="space-y-2">
          <h2 class="font-display text-lg font-semibold text-highlighted">
            {{ t('tasks.fields.description') }}
          </h2>
          <TasksMarkdown v-if="task.description" :value="task.description" />
          <p v-else class="text-sm text-muted">
            {{ t('tasks.noDescription') }}
          </p>
        </section>
      </div>
    </template>
  </UDashboardPanel>
</template>
