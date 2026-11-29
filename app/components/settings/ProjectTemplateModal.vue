<script setup lang="ts">
import type { FormSubmitEvent } from '@nuxt/ui'
import { updateProjectTemplateSchema, type UpdateProjectTemplateInput } from '#shared/schemas/templates'

/** Creates a template from `project`, or renames `template`. */
const props = defineProps<{ project?: ProjectItem, template?: ProjectTemplateItem }>()
const open = defineModel<boolean>('open', { default: false })

const { create, update } = useProjectTemplates()
const { run, busy } = useToastAction()
const { t } = useI18n()

const state = reactive({ name: '', description: '' })

watch(open, (value) => {
  if (value) {
    Object.assign(state, props.template
      ? { name: props.template.name, description: props.template.description }
      : { name: props.project?.name ?? '', description: '' })
  }
}, { immediate: true })

function onSubmit(event: FormSubmitEvent<UpdateProjectTemplateInput>) {
  return run(async () => {
    if (props.template) {
      await update(props.template.id, event.data)
    } else if (props.project) {
      await create({ projectId: props.project.id, name: state.name, description: state.description })
    }
    open.value = false
  }, props.template ? undefined : t('settings.templates.project.created'))
}
</script>

<template>
  <UModal
    v-model:open="open"
    :title="template ? t('settings.templates.project.edit') : t('settings.templates.project.fromProject')"
    :description="template ? undefined : t('settings.templates.project.fromProjectDescription')"
  >
    <template #body>
      <UForm
        id="project-template-form"
        :schema="updateProjectTemplateSchema"
        :state="state"
        class="space-y-4"
        @submit="onSubmit"
      >
        <UFormField :label="t('common.name')" name="name">
          <UInput v-model="state.name" class="w-full" autofocus />
        </UFormField>
        <UFormField :label="t('projects.description')" name="description">
          <UTextarea v-model="state.description" class="w-full" />
        </UFormField>
      </UForm>
    </template>
    <template #footer>
      <UButton
        type="submit"
        form="project-template-form"
        :label="template ? t('common.save') : t('common.create')"
        :loading="busy"
      />
    </template>
  </UModal>
</template>
