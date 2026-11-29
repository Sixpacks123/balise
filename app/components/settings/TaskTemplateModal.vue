<script setup lang="ts">
import type { FormSubmitEvent } from '@nuxt/ui'
import { taskPriorities } from '#shared/schemas/tasks'
import { createTaskTemplateSchema, type CreateTaskTemplateInput } from '#shared/schemas/templates'

const props = defineProps<{ template?: TaskTemplateItem }>()
const open = defineModel<boolean>('open', { default: false })

const { create, update } = useTaskTemplates()
const { labels } = useLabels()
const { run, busy } = useToastAction()
const { t } = useI18n()

const state = reactive<CreateTaskTemplateInput>({ name: '', titlePrefix: '', description: '', priority: 'none', labelIds: [], subtasks: [] })
/** One subtask title per line. */
const subtasks = ref('')
const priorityItems = computed(() => taskPriorities.map(value => ({ label: t(`tasks.priority.${value}`), value })))
const labelItems = computed(() => labels.value.map(label => ({ label: label.name, value: label.id })))

watch(open, (value) => {
  if (value) {
    const template = props.template
    Object.assign(state, template
      ? { name: template.name, titlePrefix: template.titlePrefix, description: template.description, priority: template.priority, labelIds: [...template.labelIds], subtasks: [...template.subtasks] }
      : { name: '', titlePrefix: '', description: '', priority: 'none', labelIds: [], subtasks: [] })
    subtasks.value = state.subtasks.join('\n')
  }
}, { immediate: true })

watch(subtasks, (value) => {
  state.subtasks = value.split('\n').map(line => line.trim()).filter(Boolean)
})

function onSubmit(event: FormSubmitEvent<CreateTaskTemplateInput>) {
  return run(async () => {
    await (props.template ? update(props.template.id, event.data) : create(event.data))
    open.value = false
  })
}
</script>

<template>
  <UModal v-model:open="open" :title="template ? t('settings.templates.task.edit') : t('settings.templates.task.create')">
    <template #body>
      <UForm
        id="task-template-form"
        :schema="createTaskTemplateSchema"
        :state="state"
        class="space-y-4"
        @submit="onSubmit"
      >
        <UFormField :label="t('common.name')" name="name">
          <UInput
            v-model="state.name"
            :placeholder="t('settings.templates.task.namePlaceholder')"
            class="w-full"
            autofocus
          />
        </UFormField>
        <UFormField :label="t('settings.templates.task.titlePrefix')" name="titlePrefix" :help="t('settings.templates.task.titlePrefixHelp')">
          <UInput v-model="state.titlePrefix" :placeholder="t('settings.templates.task.titlePrefixPlaceholder')" class="w-full" />
        </UFormField>
        <UFormField :label="t('tasks.fields.description')" name="description" :help="t('settings.templates.task.descriptionHelp')">
          <UTextarea v-model="state.description" class="w-full" :rows="6" />
        </UFormField>
        <div class="grid sm:grid-cols-2 gap-4">
          <UFormField :label="t('tasks.fields.priority')" name="priority">
            <USelect v-model="state.priority" :items="priorityItems" class="w-full" />
          </UFormField>
          <UFormField :label="t('tasks.fields.labels')" name="labelIds">
            <USelectMenu
              v-model="state.labelIds"
              :items="labelItems"
              value-key="value"
              multiple
              :placeholder="t('tasks.noLabel')"
              class="w-full"
            />
          </UFormField>
        </div>
        <UFormField :label="t('tasks.subtasks.title')" name="subtasks" :help="t('settings.templates.task.subtasksHelp')">
          <UTextarea v-model="subtasks" class="w-full" :rows="4" />
        </UFormField>
      </UForm>
    </template>
    <template #footer>
      <UButton
        type="submit"
        form="task-template-form"
        :label="template ? t('common.save') : t('common.create')"
        :loading="busy"
      />
    </template>
  </UModal>
</template>
