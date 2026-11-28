<script setup lang="ts">
import type { FormSubmitEvent } from '@nuxt/ui'
import { createWorkspaceSchema, type CreateWorkspaceInput } from '#shared/schemas/workspaces'

const open = defineModel<boolean>('open', { default: false })

const { select, refresh } = useWorkspaces()
const state = reactive({ name: '' })

async function onSubmit(event: FormSubmitEvent<CreateWorkspaceInput>) {
  const workspace = await $fetch('/api/workspaces', { method: 'POST', body: event.data })
  await refresh()
  select(workspace.id)
  state.name = ''
  open.value = false
}
</script>

<template>
  <UModal v-model:open="open" title="New workspace">
    <template #body>
      <UForm
        :schema="createWorkspaceSchema"
        :state="state"
        class="space-y-4"
        @submit="onSubmit"
      >
        <UFormField label="Name" name="name">
          <UInput v-model="state.name" class="w-full" autofocus />
        </UFormField>
        <UButton type="submit" label="Create" />
      </UForm>
    </template>
  </UModal>
</template>
