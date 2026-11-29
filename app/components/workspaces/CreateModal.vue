<script setup lang="ts">
import type { FormSubmitEvent } from '@nuxt/ui'
import { createWorkspaceSchema, type CreateWorkspaceInput } from '#shared/schemas/workspaces'

const open = defineModel<boolean>('open', { default: false })

const { t, locale } = useI18n()
const { create } = useWorkspaces()
const state = reactive({ name: '' })

async function onSubmit(event: FormSubmitEvent<CreateWorkspaceInput>) {
  await create({ ...event.data, locale: locale.value })
  state.name = ''
  open.value = false
}
</script>

<template>
  <UModal v-model:open="open" :title="t('workspaces.new')">
    <template #body>
      <UForm
        :schema="createWorkspaceSchema"
        :state="state"
        class="space-y-4"
        @submit="onSubmit"
      >
        <UFormField :label="t('common.name')" name="name">
          <UInput v-model="state.name" class="w-full" autofocus />
        </UFormField>
        <UButton type="submit" :label="t('common.create')" />
      </UForm>
    </template>
  </UModal>
</template>
