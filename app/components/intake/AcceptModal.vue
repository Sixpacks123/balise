<script setup lang="ts">
import type { FormSubmitEvent } from '@nuxt/ui'
import { acceptIntakeRequestSchema, type AcceptIntakeRequestInput } from '#shared/schemas/intake'
import { taskPriorities, taskStatuses } from '#shared/schemas/tasks'

const props = defineProps<{ request?: IntakeRequestItem }>()
const emit = defineEmits<{ close: [] }>()

const { projects } = useProjects()
const { members } = useMembers()
const { accept } = useIntake()
const toast = useToast()

const projectItems = computed(() => projects.value.filter(p => !p.archivedAt).map(p => ({ label: `${p.key} · ${p.name}`, value: p.id })))
const statusItems = taskStatuses.map(value => ({ label: statusMeta[value].label, icon: statusMeta[value].icon, value }))
const priorityItems = taskPriorities.map(value => ({ label: priorityMeta[value].label, icon: priorityMeta[value].icon, value }))
const memberItems = computed(() => [{ label: 'Unassigned', value: null }, ...members.value.map(m => ({ label: m.name, value: m.userId }))])

const state = reactive<Partial<AcceptIntakeRequestInput>>({ status: 'backlog', priority: 'none', assigneeId: null })

const open = computed({
  get: () => !!props.request,
  set: value => !value && emit('close')
})

async function onSubmit(event: FormSubmitEvent<AcceptIntakeRequestInput>) {
  try {
    const request = await accept(props.request!.id, event.data)
    emit('close')
    toast.add({ title: `${request.taskRef} created`, color: 'success', actions: [{ label: 'Open', to: { path: '/tasks', query: { task: request.taskRef } } }] })
  } catch (error) {
    toast.add({ title: errorMessage(error), color: 'error' })
  }
}
</script>

<template>
  <UModal
    v-model:open="open"
    title="Accept the request"
    :description="request ? `Creates a task « ${request.title} » with the request's description.` : undefined"
  >
    <template #body>
      <UForm
        :schema="acceptIntakeRequestSchema"
        :state="state"
        class="space-y-4"
        @submit="onSubmit"
      >
        <UFormField label="Project" name="projectId">
          <USelect
            v-model="state.projectId"
            :items="projectItems"
            placeholder="Choose a project"
            class="w-full"
          />
        </UFormField>
        <div class="grid grid-cols-2 gap-4">
          <UFormField label="Status" name="status">
            <USelect v-model="state.status" :items="statusItems" class="w-full" />
          </UFormField>
          <UFormField label="Priority" name="priority">
            <USelect v-model="state.priority" :items="priorityItems" class="w-full" />
          </UFormField>
          <UFormField label="Assignee" name="assigneeId" class="col-span-2">
            <USelect v-model="state.assigneeId" :items="memberItems" class="w-full" />
          </UFormField>
        </div>
        <UButton type="submit" label="Create task" :disabled="!state.projectId" />
      </UForm>
    </template>
  </UModal>
</template>
