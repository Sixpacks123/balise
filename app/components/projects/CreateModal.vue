<script setup lang="ts">
import type { FormSubmitEvent } from '@nuxt/ui'
import { createProjectSchema, type CreateProjectInput } from '#shared/schemas/projects'

const open = defineModel<boolean>('open', { default: false })

const { workspaceId, refresh } = useProjects()
const toast = useToast()
const state = reactive<CreateProjectInput>({ key: '', name: '', description: '' })

async function onSubmit(event: FormSubmitEvent<CreateProjectInput>) {
  try {
    const project = await $fetch(`/api/workspaces/${workspaceId.value}/projects`, { method: 'POST', body: event.data })
    await refresh()
    Object.assign(state, { key: '', name: '', description: '' })
    open.value = false
    await navigateTo(`/projects/${project.key}`)
  } catch (error) {
    toast.add({ title: errorMessage(error), color: 'error' })
  }
}
</script>

<template>
  <UModal v-model:open="open" title="New project">
    <template #body>
      <UForm
        :schema="createProjectSchema"
        :state="state"
        class="space-y-4"
        @submit="onSubmit"
      >
        <UFormField label="Name" name="name">
          <UInput v-model="state.name" class="w-full" autofocus />
        </UFormField>
        <UFormField label="Key" name="key" help="Prefix of task references, e.g. BAL-12">
          <UInput v-model="state.key" class="w-full" placeholder="BAL" />
        </UFormField>
        <UFormField label="Description" name="description">
          <UTextarea v-model="state.description" class="w-full" />
        </UFormField>
        <UButton type="submit" label="Create" />
      </UForm>
    </template>
  </UModal>
</template>
