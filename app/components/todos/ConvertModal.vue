<script setup lang="ts">
import type { FormSubmitEvent } from '@nuxt/ui'
import { taskPriorities, taskStatuses } from '#shared/schemas/tasks'
import { convertTodoSchema, type ConvertTodoInput } from '#shared/schemas/todos'

const props = defineProps<{ todo?: TodoItem }>()
const emit = defineEmits<{ close: [] }>()

const { projects } = useProjects()
const { convert } = useTodos()
const toast = useToast()
const { t } = useI18n()

const projectItems = computed(() => projects.value.filter(p => !p.archivedAt).map(p => ({ label: `${p.key} · ${p.name}`, value: p.id })))
const statusItems = taskStatuses.map(value => ({ label: statusMeta[value].label, icon: statusMeta[value].icon, value }))
const priorityItems = taskPriorities.map(value => ({ label: priorityMeta[value].label, icon: priorityMeta[value].icon, value }))

const state = reactive<Partial<ConvertTodoInput>>({ status: 'todo', priority: 'none' })

const open = computed({
  get: () => !!props.todo,
  set: value => !value && emit('close')
})

async function onSubmit(event: FormSubmitEvent<ConvertTodoInput>) {
  try {
    const task = await convert(props.todo!.id, event.data)
    emit('close')
    toast.add({ title: t('common.taskCreated', { ref: task.ref }), color: 'success', actions: [{ label: t('common.open'), to: { path: '/tasks', query: { task: task.ref } } }] })
  } catch (error) {
    toast.add({ title: errorMessage(error), color: 'error' })
  }
}
</script>

<template>
  <UModal
    v-model:open="open"
    :title="t('todos.convert.title')"
    :description="t('todos.convert.description')"
  >
    <template #body>
      <UForm
        :schema="convertTodoSchema"
        :state="state"
        class="space-y-4"
        @submit="onSubmit"
      >
        <UFormField :label="t('todos.convert.project')" name="projectId">
          <USelect
            v-model="state.projectId"
            :items="projectItems"
            :placeholder="t('todos.convert.projectPlaceholder')"
            class="w-full"
          />
        </UFormField>
        <div class="grid grid-cols-2 gap-4">
          <UFormField :label="t('todos.convert.status')" name="status">
            <USelect v-model="state.status" :items="statusItems" class="w-full" />
          </UFormField>
          <UFormField :label="t('todos.convert.priority')" name="priority">
            <USelect v-model="state.priority" :items="priorityItems" class="w-full" />
          </UFormField>
        </div>
        <UButton type="submit" :label="t('todos.convert.submit')" :disabled="!state.projectId" />
      </UForm>
    </template>
  </UModal>
</template>
