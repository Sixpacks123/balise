<script setup lang="ts">
import type { FormSubmitEvent } from '@nuxt/ui'
import { createTaskSchema, type CreateTaskInput } from '#shared/schemas/tasks'

const props = defineProps<{
  project: ProjectItem
  members: MemberItem[]
  labels: LabelItem[]
  planning: { milestones: MilestoneItem[], cycles: CycleItem[], releases: ReleaseItem[] }
  defaults?: Partial<CreateTaskInput>
}>()
const emit = defineEmits<{ created: [task: TaskItem] }>()
const open = defineModel<boolean>('open', { default: false })

const { current } = useWorkspaces()
const toast = useToast()

function initial(): CreateTaskInput {
  const task: CreateTaskInput = { projectId: props.project.id, parentId: null, title: '', description: '', status: 'todo', priority: 'none', assigneeId: null, dueDate: null, labelIds: [], milestoneId: null, cycleId: null, releaseIds: [] }
  return Object.assign(task, props.defaults)
}

const state = reactive(initial())
watch([() => props.project.id, () => props.defaults], () => Object.assign(state, initial()))

async function onSubmit(event: FormSubmitEvent<CreateTaskInput>) {
  try {
    const task = await $fetch<TaskItem>(`/api/workspaces/${current.value?.id}/tasks`, { method: 'POST', body: event.data })
    Object.assign(state, initial())
    open.value = false
    emit('created', task)
  } catch (error) {
    toast.add({ title: errorMessage(error), color: 'error' })
  }
}
</script>

<template>
  <UModal v-model:open="open" :title="state.parentId ? 'New subtask' : `New task in ${project.name}`">
    <template #body>
      <UForm
        :schema="createTaskSchema"
        :state="state"
        class="space-y-4"
        @submit="onSubmit"
      >
        <UFormField label="Title" name="title">
          <UInput v-model="state.title" class="w-full" autofocus />
        </UFormField>
        <UFormField label="Description" name="description">
          <UTextarea v-model="state.description" class="w-full" :rows="4" />
        </UFormField>
        <TasksFields
          v-model:status="state.status"
          v-model:priority="state.priority"
          v-model:assignee-id="state.assigneeId"
          v-model:due-date="state.dueDate"
          v-model:label-ids="state.labelIds"
          v-model:milestone-id="state.milestoneId"
          v-model:cycle-id="state.cycleId"
          v-model:release-ids="state.releaseIds"
          :members="members"
          :labels="labels"
          :planning="planning"
        />
        <UButton type="submit" label="Create" />
      </UForm>
    </template>
  </UModal>
</template>
