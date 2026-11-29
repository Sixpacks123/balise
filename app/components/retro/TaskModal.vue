<script setup lang="ts">
import type { FormSubmitEvent } from '@nuxt/ui'
import { retroTaskSchema, type RetroTaskInput } from '#shared/schemas/retros'

const props = defineProps<{ card?: RetroCardItem, projectId: string | null }>()
const emit = defineEmits<{ close: [], submit: [input: RetroTaskInput] }>()

const { projects } = useProjects()
const { members } = useMembers()
const { t } = useI18n()

const projectItems = computed(() => projects.value.filter(p => !p.archivedAt).map(p => ({ label: `${p.key} · ${p.name}`, value: p.id })))
const memberItems = computed(() => members.value.filter(member => member.role !== 'guest').map(member => ({ label: member.name, value: member.userId })))

const state = reactive<Partial<RetroTaskInput>>({})
watch(() => props.card, () => Object.assign(state, { projectId: props.projectId ?? undefined, assigneeId: null, dueDate: null }), { immediate: true })
const dueDate = computed({ get: () => state.dueDate ?? '', set: value => state.dueDate = value || null })

const open = computed({
  get: () => !!props.card,
  set: value => !value && emit('close')
})

function onSubmit(event: FormSubmitEvent<RetroTaskInput>) {
  emit('submit', event.data)
}
</script>

<template>
  <UModal
    v-model:open="open"
    :title="t('retro.task.title')"
    :description="card?.text?.split('\n')[0]"
  >
    <template #body>
      <UForm
        :schema="retroTaskSchema"
        :state="state"
        class="space-y-4"
        @submit="onSubmit"
      >
        <UFormField :label="t('tasks.fields.project')" name="projectId">
          <USelect
            v-model="state.projectId"
            :items="projectItems"
            :disabled="!!projectId"
            class="w-full"
          />
        </UFormField>
        <div class="grid grid-cols-2 gap-4">
          <UFormField :label="t('tasks.fields.assignee')" name="assigneeId">
            <USelectMenu
              v-model="state.assigneeId"
              :items="memberItems"
              value-key="value"
              :placeholder="t('tasks.unassigned')"
              clear
              class="w-full"
            />
          </UFormField>
          <UFormField :label="t('tasks.fields.dueDate')" name="dueDate">
            <UInput v-model="dueDate" type="date" class="w-full" />
          </UFormField>
        </div>
        <UButton type="submit" :label="t('retro.task.submit')" :disabled="!state.projectId" />
      </UForm>
    </template>
  </UModal>
</template>
