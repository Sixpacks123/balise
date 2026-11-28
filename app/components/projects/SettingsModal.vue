<script setup lang="ts">
import type { FormSubmitEvent } from '@nuxt/ui'
import { updateProjectSchema, type ProjectKind, type UpdateProjectInput } from '#shared/schemas/projects'

const props = defineProps<{ project: ProjectItem }>()
const open = defineModel<boolean>('open', { default: false })

const { t } = useI18n()
const { update } = useProjects()
const toast = useToast()
const state = reactive<{ name: string, description: string, kind: ProjectKind }>({ name: '', description: '', kind: 'development' })

watch(open, (value) => {
  if (value) {
    Object.assign(state, { name: props.project.name, description: props.project.description, kind: props.project.kind })
  }
}, { immediate: true })

async function onSubmit(event: FormSubmitEvent<UpdateProjectInput>) {
  try {
    await update(props.project.id, event.data)
    open.value = false
    toast.add({ title: t('projects.settings.saved'), color: 'success' })
  } catch (error) {
    toast.add({ title: errorMessage(error), color: 'error' })
  }
}
</script>

<template>
  <UModal v-model:open="open" :title="t('projects.settings.title')">
    <template #body>
      <UForm
        :schema="updateProjectSchema"
        :state="state"
        class="space-y-4"
        @submit="onSubmit"
      >
        <UFormField :label="t('common.name')" name="name">
          <UInput v-model="state.name" class="w-full" />
        </UFormField>
        <UFormField :label="t('projects.description')" name="description">
          <UTextarea v-model="state.description" class="w-full" />
        </UFormField>
        <ProjectsKindField v-model="state.kind" :help="t('projects.settings.kindHelp')" />
        <UButton type="submit" :label="t('common.save')" />
      </UForm>
    </template>
  </UModal>
</template>
