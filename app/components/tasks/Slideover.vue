<script setup lang="ts">
import type { CreateTaskInput, TaskPriority, TaskRecurrence, TaskStatus } from '#shared/schemas/tasks'

const props = defineProps<{
  task?: TaskItem
  tasks: TaskItem[]
  members: MemberItem[]
  labels: LabelItem[]
  planning: { milestones: MilestoneItem[], cycles: CycleItem[], releases: ReleaseItem[] }
  update: (task: TaskItem, changes: TaskChanges) => Promise<void>
}>()
const emit = defineEmits<{ close: [], open: [task: TaskItem], create: [defaults: Partial<CreateTaskInput>] }>()

const parent = computed(() => props.tasks.find(task => task.id === props.task?.parentId))
const subtasks = computed(() => props.tasks.filter(task => task.parentId && task.parentId === props.task?.id))
const subtasksDone = computed(() => subtasks.value.filter(task => task.status === 'done').length)

const toast = useToast()
const { user } = useUserSession()
const { canEdit, canComment, canManage } = usePermissions()

const taskId = () => props.task?.id
const { remove } = useTasks(() => props.task?.projectId)
const { comments, add: addTaskComment, remove: removeComment } = useTaskComments(taskId)
const { items: gitlabItems } = useTaskGitlab(taskId)
const { tasks: workspaceTasks } = useTasks('all')
const blockerItems = computed(() => workspaceTasks.value
  .filter(task => task.id !== props.task?.id)
  .map(task => ({ label: `${task.ref} ${task.title}`, value: task.id })))
const lateBlockers = computed(() => {
  const due = props.task?.dueDate
  return due ? props.task!.blockedBy.filter(blocker => blocker.dueDate && blocker.dueDate > due && !['done', 'canceled'].includes(blocker.status)) : []
})

function taskLink(ref: string) {
  return `/projects/${ref.split('-')[0]}?task=${ref}`
}

const { reminders, add: addReminder, remove: removeReminder } = useTaskReminders(taskId)

const remindAt = ref('')

async function onRemind() {
  try {
    await addReminder(new Date(remindAt.value))
    remindAt.value = ''
  } catch (error) {
    toast.add({ title: errorMessage(error), color: 'error' })
  }
}

const title = ref('')
const description = ref('')
watch(() => props.task, (task) => {
  title.value = task?.title ?? ''
  description.value = task?.description ?? ''
}, { immediate: true })

function save(changes: TaskChanges) {
  if (props.task) {
    props.update(props.task, changes)
  }
}

const newComment = ref('')

async function addComment() {
  try {
    await addTaskComment(newComment.value)
    newComment.value = ''
  } catch (error) {
    toast.add({ title: errorMessage(error), color: 'error' })
  }
}

async function removeTask() {
  if (props.task) {
    await remove(props.task.id)
    emit('close')
  }
}
</script>

<template>
  <USlideover
    :open="!!task"
    :title="task?.ref"
    :ui="{ content: 'sm:max-w-xl' }"
    @update:open="open => !open && emit('close')"
  >
    <template #body>
      <div v-if="task" class="space-y-6">
        <UInput
          v-model="title"
          size="xl"
          variant="ghost"
          class="w-full"
          :disabled="!canEdit"
          @change="title.trim() && title !== task.title && save({ title: title.trim() })"
        />

        <TasksFields
          :status="task.status"
          :priority="task.priority"
          :assignee-id="task.assigneeId"
          :due-date="task.dueDate"
          :recurrence="task.recurrence"
          :label-ids="task.labelIds"
          :milestone-id="task.milestoneId"
          :cycle-id="task.cycleId"
          :release-ids="task.releaseIds"
          :members="members"
          :labels="labels"
          :planning="planning"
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
        />

        <UFormField label="Description">
          <UTextarea
            v-model="description"
            :rows="6"
            autoresize
            class="w-full"
            :disabled="!canEdit"
          />
          <UButton
            v-if="description !== task.description"
            label="Save description"
            size="sm"
            class="mt-2"
            @click="save({ description })"
          />
        </UFormField>

        <section v-if="task.parentId" class="flex items-center gap-2 text-sm">
          <span class="text-muted">Subtask of</span>
          <UButton
            :label="parent ? `${parent.ref} ${parent.title}` : task.parentRef ?? ''"
            color="neutral"
            variant="link"
            class="p-0 truncate"
            @click="parent && emit('open', parent)"
          />
          <UButton
            v-if="canEdit"
            icon="i-lucide-unlink"
            size="xs"
            color="neutral"
            variant="ghost"
            aria-label="Detach from parent"
            @click="save({ parentId: null })"
          />
        </section>

        <section v-else class="space-y-2">
          <div class="flex items-center justify-between">
            <h3 class="text-sm font-medium text-highlighted">
              Subtasks
              <span v-if="subtasks.length" class="text-muted font-normal">{{ subtasksDone }}/{{ subtasks.length }}</span>
            </h3>
            <UButton
              v-if="canEdit"
              label="Add subtask"
              icon="i-lucide-plus"
              size="xs"
              color="neutral"
              variant="ghost"
              @click="emit('create', { parentId: task.id, milestoneId: task.milestoneId, cycleId: task.cycleId })"
            />
          </div>
          <ul v-if="subtasks.length" role="list" class="space-y-1">
            <li v-for="subtask in subtasks" :key="subtask.id">
              <button type="button" class="flex w-full items-center gap-2 rounded-md px-2 py-1 text-sm text-start hover:bg-elevated" @click="emit('open', subtask)">
                <UIcon :name="statusMeta[subtask.status].icon" class="size-4 text-muted shrink-0" />
                <span class="text-muted shrink-0">{{ subtask.ref }}</span>
                <span class="truncate" :class="{ 'line-through text-muted': subtask.status === 'done' || subtask.status === 'canceled' }">{{ subtask.title }}</span>
              </button>
            </li>
          </ul>
        </section>

        <section class="space-y-2">
          <h3 class="text-sm font-medium text-highlighted">
            Dependencies
          </h3>
          <UFormField label="Blocked by">
            <USelectMenu
              :model-value="task.blockedBy.map(blocker => blocker.id)"
              :items="blockerItems"
              value-key="value"
              multiple
              placeholder="No blocking task"
              class="w-full"
              :disabled="!canEdit"
              @update:model-value="(blockedByIds: string[]) => save({ blockedByIds })"
            />
          </UFormField>
          <UAlert
            v-for="blocker in lateBlockers"
            :key="blocker.id"
            color="warning"
            variant="subtle"
            icon="i-lucide-triangle-alert"
            :title="`${blocker.ref} is due ${blocker.dueDate}, after this task.`"
          />
          <ul role="list" class="space-y-1 text-sm">
            <li v-for="blocker in task.blockedBy" :key="blocker.id" class="flex items-center gap-2">
              <UIcon :name="statusMeta[blocker.status].icon" class="size-4 text-muted" />
              <ULink :to="taskLink(blocker.ref)" class="truncate">
                {{ blocker.ref }} {{ blocker.title }}
              </ULink>
            </li>
          </ul>
          <div v-if="task.blocks.length" class="space-y-1 text-sm">
            <p class="text-muted">
              Blocks
            </p>
            <ul role="list" class="space-y-1">
              <li v-for="blocked in task.blocks" :key="blocked.id" class="flex items-center gap-2">
                <UIcon :name="statusMeta[blocked.status].icon" class="size-4 text-muted" />
                <ULink :to="taskLink(blocked.ref)" class="truncate">
                  {{ blocked.ref }} {{ blocked.title }}
                </ULink>
              </li>
            </ul>
          </div>
        </section>

        <section class="space-y-2">
          <h3 class="text-sm font-medium text-highlighted">
            Reminders
          </h3>
          <ul v-if="reminders.length" role="list" class="space-y-1 text-sm">
            <li v-for="reminder in reminders" :key="reminder.id" class="flex items-center gap-2">
              <UIcon name="i-lucide-alarm-clock" class="size-4 text-muted" />
              <span :class="{ 'text-muted line-through': reminder.sentAt }">{{ new Date(reminder.remindAt).toLocaleString() }}</span>
              <UButton
                icon="i-lucide-x"
                size="xs"
                color="neutral"
                variant="ghost"
                aria-label="Delete reminder"
                @click="removeReminder(reminder.id)"
              />
            </li>
          </ul>
          <form class="flex items-center gap-2" @submit.prevent="onRemind">
            <UInput v-model="remindAt" type="datetime-local" size="sm" />
            <UButton
              type="submit"
              label="Remind me"
              size="sm"
              color="neutral"
              variant="outline"
              :disabled="!remindAt"
            />
          </form>
        </section>

        <section v-if="gitlabItems.length" class="space-y-2">
          <h3 class="text-sm font-medium text-highlighted">
            GitLab
          </h3>
          <ul role="list" class="space-y-1 text-sm">
            <li v-for="item in gitlabItems" :key="item.id" class="flex items-center gap-2">
              <UIcon :name="item.kind === 'merge_request' ? 'i-lucide-git-pull-request' : 'i-lucide-circle-dot'" class="size-4 text-muted" />
              <ULink :to="item.url" target="_blank" class="truncate">
                {{ item.kind === 'merge_request' ? '!' : '#' }}{{ item.externalId }} {{ item.title }}
              </ULink>
              <UBadge
                :label="item.state"
                variant="subtle"
                color="neutral"
                size="sm"
              />
            </li>
          </ul>
        </section>

        <section class="space-y-3">
          <h3 class="text-sm font-medium text-highlighted">
            Comments
          </h3>
          <p v-if="!comments.length" class="text-sm text-muted">
            No comment yet.
          </p>
          <ul v-else role="list" class="space-y-3">
            <li v-for="comment in comments" :key="comment.id" class="text-sm">
              <div class="flex items-center justify-between text-muted">
                <span><span class="text-highlighted font-medium">{{ comment.authorName ?? 'Former member' }}</span> · {{ new Date(comment.createdAt).toLocaleString() }}</span>
                <UButton
                  v-if="canComment && (canManage || comment.authorId === user?.id)"
                  icon="i-lucide-trash"
                  size="xs"
                  color="neutral"
                  variant="ghost"
                  aria-label="Delete comment"
                  @click="removeComment(comment.id)"
                />
              </div>
              <p class="whitespace-pre-wrap">
                {{ comment.body }}
              </p>
            </li>
          </ul>
          <form v-if="canComment" class="space-y-2" @submit.prevent="addComment">
            <UTextarea v-model="newComment" placeholder="Write a comment" class="w-full" />
            <UButton type="submit" label="Comment" :disabled="!newComment.trim()" />
          </form>
        </section>
      </div>
    </template>

    <template v-if="task && canEdit" #footer>
      <UButton
        label="Delete task"
        color="error"
        variant="ghost"
        icon="i-lucide-trash"
        @click="removeTask"
      />
    </template>
  </USlideover>
</template>
