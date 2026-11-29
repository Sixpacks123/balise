<script setup lang="ts">
import type { FormSubmitEvent } from '@nuxt/ui'
import { createProjectSchema, type CreateProjectInput, type ProjectKind } from '#shared/schemas/projects'

const open = defineModel<boolean>('open', { default: false })

const { t } = useI18n()
const { create } = useProjects()
const toast = useToast()
const { templates } = useProjectTemplates()
const templateItems = computed(() => templates.value.map(template => ({
  label: template.name,
  description: t('settings.templates.project.summary', { milestones: template.milestones.length, tasks: template.taskCount }),
  value: template.id
})))

function blank(): CreateProjectInput & { kind: ProjectKind } {
  return { key: '', name: '', description: '', kind: 'development', templateId: undefined }
}

const state = reactive(blank())

async function onSubmit(event: FormSubmitEvent<CreateProjectInput>) {
  try {
    const project = await create(event.data)
    Object.assign(state, blank())
    open.value = false
    await navigateTo(`/projects/${project.key}`)
  } catch (error) {
    toast.add({ title: errorMessage(error), color: 'error' })
  }
}
</script>

<template>
  <UModal v-model:open="open" :title="t('projects.new')">
    <template #body>
      <UForm
        :schema="createProjectSchema"
        :state="state"
        class="space-y-4"
        @submit="onSubmit"
      >
        <UFormField :label="t('common.name')" name="name">
          <UInput v-model="state.name" class="w-full" autofocus />
        </UFormField>
        <UFormField :label="t('projects.key')" name="key" :help="t('projects.keyHelp')">
          <UInput v-model="state.key" class="w-full" placeholder="BAL" />
        </UFormField>
        <UFormField :label="t('projects.description')" name="description">
          <UTextarea v-model="state.description" class="w-full" />
        </UFormField>
        <ProjectsKindField v-model="state.kind" />
        <UFormField
          v-if="templateItems.length"
          :label="t('projects.template.label')"
          name="templateId"
          :help="t('projects.template.help')"
        >
          <USelectMenu
            :model-value="state.templateId"
            :items="templateItems"
            value-key="value"
            :placeholder="t('projects.template.none')"
            clear
            class="w-full"
            @update:model-value="templateId => state.templateId = templateId ?? undefined"
          />
        </UFormField>
        <UButton type="submit" :label="t('common.create')" />
      </UForm>
    </template>
  </UModal>
</template>
