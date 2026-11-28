<script setup lang="ts">
import type { FormSubmitEvent } from '@nuxt/ui'
import { createIntakeRequestSchema, type CreateIntakeRequestInput } from '#shared/schemas/intake'

const open = defineModel<boolean>('open', { default: false })

const { create } = useIntake()
const toast = useToast()
const { t } = useI18n()

const state = reactive<CreateIntakeRequestInput>({ title: '', description: '' })

async function onSubmit(event: FormSubmitEvent<CreateIntakeRequestInput>) {
  try {
    await create(event.data)
    Object.assign(state, { title: '', description: '' })
    open.value = false
  } catch (error) {
    toast.add({ title: errorMessage(error), color: 'error' })
  }
}
</script>

<template>
  <UModal
    v-model:open="open"
    :title="t('triage.create.title')"
    :description="t('triage.create.description')"
  >
    <template #body>
      <UForm
        :schema="createIntakeRequestSchema"
        :state="state"
        class="space-y-4"
        @submit="onSubmit"
      >
        <UFormField :label="t('triage.create.name')" name="title">
          <UInput v-model="state.title" class="w-full" autofocus />
        </UFormField>
        <UFormField :label="t('triage.create.details')" name="description">
          <UTextarea v-model="state.description" class="w-full" :rows="5" />
        </UFormField>
        <UButton type="submit" :label="t('triage.create.submit')" />
      </UForm>
    </template>
  </UModal>
</template>
