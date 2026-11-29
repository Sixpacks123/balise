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
const { t } = useI18n()

const projectItems = computed(() => projects.value.filter(p => !p.archivedAt).map(p => ({ label: `${p.key} · ${p.name}`, value: p.id })))
const statusItems = taskStatuses.map(value => ({ ...metaItem(statusMeta[value]), value }))
const priorityItems = taskPriorities.map(value => ({ ...metaItem(priorityMeta[value]), value }))
const memberItems = computed(() => [{ label: t('triage.acceptModal.unassigned'), value: null }, ...members.value.map(m => ({ label: m.name, value: m.userId }))])

const state = reactive<Partial<AcceptIntakeRequestInput>>({ status: 'backlog', priority: 'none', assigneeId: null })

// A request from a project form goes to that project by default.
watch(() => props.request, (request) => {
  if (request?.formProjectId) state.projectId = request.formProjectId
})

const open = computed({
  get: () => !!props.request,
  set: value => !value && emit('close')
})

async function onSubmit(event: FormSubmitEvent<AcceptIntakeRequestInput>) {
  try {
    const request = await accept(props.request!.id, event.data)
    emit('close')
    toast.add({ title: t('common.taskCreated', { ref: request.taskRef }), color: 'success', actions: request.taskRef ? [{ label: t('common.open'), to: taskPath(request.taskRef) }] : undefined })
  } catch (error) {
    toast.add({ title: errorMessage(error), color: 'error' })
  }
}
</script>

<template>
  <UModal
    v-model:open="open"
    :title="t('triage.acceptModal.title')"
    :description="request ? t('triage.acceptModal.description', { title: request.title }) : undefined"
  >
    <template #body>
      <UForm
        :schema="acceptIntakeRequestSchema"
        :state="state"
        class="space-y-4"
        @submit="onSubmit"
      >
        <UFormField :label="t('triage.acceptModal.project')" name="projectId">
          <USelect
            v-model="state.projectId"
            :items="projectItems"
            :placeholder="t('triage.acceptModal.projectPlaceholder')"
            class="w-full"
          />
        </UFormField>
        <div class="grid grid-cols-2 gap-4">
          <UFormField :label="t('triage.acceptModal.status')" name="status">
            <USelect v-model="state.status" :items="statusItems" class="w-full" />
          </UFormField>
          <UFormField :label="t('triage.acceptModal.priority')" name="priority">
            <USelect v-model="state.priority" :items="priorityItems" class="w-full" />
          </UFormField>
          <UFormField :label="t('triage.acceptModal.assignee')" name="assigneeId" class="col-span-2">
            <USelect v-model="state.assigneeId" :items="memberItems" class="w-full" />
          </UFormField>
        </div>
        <UButton type="submit" :label="t('triage.acceptModal.submit')" :disabled="!state.projectId" />
      </UForm>
    </template>
  </UModal>
</template>
