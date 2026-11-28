<script setup lang="ts">
import type { FormSubmitEvent } from '@nuxt/ui'
import { createTaskSchema, type CreateTaskInput } from '#shared/schemas/tasks'

const props = defineProps<{
  project: ProjectItem
  members: MemberItem[]
  labels: LabelItem[]
  planning: { milestones: MilestoneItem[], cycles?: CycleItem[], releases?: ReleaseItem[] }
  defaults?: Partial<CreateTaskInput>
}>()
const emit = defineEmits<{ created: [task: TaskItem] }>()
const open = defineModel<boolean>('open', { default: false })

const { create } = useTasks(() => props.project.id)
const toast = useToast()
const { t } = useI18n()

function initial(): CreateTaskInput {
  const task: CreateTaskInput = { projectId: props.project.id, parentId: null, title: '', description: '', status: 'todo', priority: 'none', assigneeId: null, dueDate: null, recurrence: null, labelIds: [], milestoneId: null, cycleId: null, releaseIds: [] }
  Object.assign(task, props.defaults)
  task.statusId ??= props.project.statuses.find(status => status.category === (task.status ?? 'todo'))?.id
  return task
}

const state = reactive(initial())
const { similar } = useSimilarTasks(() => state.title)
watch([() => props.project.id, () => props.defaults], () => Object.assign(state, initial()))

async function onSubmit(event: FormSubmitEvent<CreateTaskInput>) {
  try {
    const task = await create(event.data)
    Object.assign(state, initial())
    open.value = false
    emit('created', task)
  } catch (error) {
    toast.add({ title: errorMessage(error), color: 'error' })
  }
}
</script>

<template>
  <UModal v-model:open="open" :title="state.parentId ? t('tasks.newSubtask') : t('tasks.newIn', { project: project.name })">
    <template #body>
      <UForm
        :schema="createTaskSchema"
        :state="state"
        class="space-y-4"
        @submit="onSubmit"
      >
        <UFormField :label="t('tasks.fields.title')" name="title">
          <UInput v-model="state.title" class="w-full" autofocus />
        </UFormField>
        <div v-if="similar.length" class="text-sm space-y-1">
          <p class="text-muted">
            {{ t('tasks.relations.similar') }}
          </p>
          <ul role="list" class="space-y-0.5">
            <li v-for="task in similar" :key="task.id" class="flex items-center gap-2">
              <UIcon :name="statusMeta[task.status].icon" class="size-4 text-muted shrink-0" />
              <NuxtLink :to="taskPath(task.ref)" target="_blank" class="truncate hover:underline">
                <span class="text-muted">{{ task.ref }}</span> {{ task.title }}
              </NuxtLink>
            </li>
          </ul>
        </div>
        <UFormField :label="t('tasks.fields.description')" name="description">
          <UTextarea v-model="state.description" class="w-full" :rows="4" />
        </UFormField>
        <TasksFields
          v-model:status-id="state.statusId"
          v-model:priority="state.priority"
          v-model:assignee-id="state.assigneeId"
          v-model:due-date="state.dueDate"
          v-model:recurrence="state.recurrence"
          v-model:label-ids="state.labelIds"
          v-model:milestone-id="state.milestoneId"
          v-model:cycle-id="state.cycleId"
          v-model:release-ids="state.releaseIds"
          :statuses="project.statuses"
          :members="members"
          :labels="labels"
          :planning="planning"
        />
        <UButton type="submit" :label="t('common.create')" />
      </UForm>
    </template>
  </UModal>
</template>
