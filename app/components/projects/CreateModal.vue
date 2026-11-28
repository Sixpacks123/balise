<script setup lang="ts">
import type { FormSubmitEvent } from '@nuxt/ui'
import { createProjectSchema, type CreateProjectInput, type ProjectKind } from '#shared/schemas/projects'

const open = defineModel<boolean>('open', { default: false })

const { t } = useI18n()
const { create } = useProjects()
const toast = useToast()
const state = reactive<CreateProjectInput & { kind: ProjectKind }>({ key: '', name: '', description: '', kind: 'development' })

async function onSubmit(event: FormSubmitEvent<CreateProjectInput>) {
  try {
    const project = await create(event.data)
    Object.assign(state, { key: '', name: '', description: '', kind: 'development' })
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
        <UButton type="submit" :label="t('common.create')" />
      </UForm>
    </template>
  </UModal>
</template>
