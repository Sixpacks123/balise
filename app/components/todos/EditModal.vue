<script setup lang="ts">
import type { FormSubmitEvent } from '@nuxt/ui'
import { updateTodoSchema, type UpdateTodoInput } from '#shared/schemas/todos'

const props = defineProps<{ todo?: TodoItem }>()
const emit = defineEmits<{ close: [] }>()

const { update } = useTodos()
const toast = useToast()
const { t } = useI18n()

const state = reactive<UpdateTodoInput>({})
watch(() => props.todo, (todo) => {
  if (todo) Object.assign(state, { title: todo.title, notes: todo.notes, dueDate: todo.dueDate })
}, { immediate: true })

const due = computed({
  get: () => state.dueDate ?? '',
  set: value => state.dueDate = value || null
})

const open = computed({
  get: () => !!props.todo,
  set: value => !value && emit('close')
})

async function onSubmit(event: FormSubmitEvent<UpdateTodoInput>) {
  try {
    await update(props.todo!.id, event.data)
    emit('close')
  } catch (error) {
    toast.add({ title: errorMessage(error), color: 'error' })
  }
}
</script>

<template>
  <UModal v-model:open="open" :title="t('todos.edit.title')">
    <template #body>
      <UForm
        :schema="updateTodoSchema"
        :state="state"
        class="space-y-4"
        @submit="onSubmit"
      >
        <UFormField :label="t('todos.edit.name')" name="title">
          <UInput v-model="state.title" class="w-full" autofocus />
        </UFormField>
        <UFormField :label="t('todos.edit.notes')" name="notes">
          <UTextarea v-model="state.notes" class="w-full" :rows="4" />
        </UFormField>
        <UFormField :label="t('todos.edit.dueDate')" name="dueDate">
          <UInput v-model="due" type="date" class="w-full" />
        </UFormField>
        <UButton type="submit" :label="t('todos.edit.save')" />
      </UForm>
    </template>
  </UModal>
</template>
