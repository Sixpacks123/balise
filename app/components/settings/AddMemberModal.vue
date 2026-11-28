<script setup lang="ts">
import type { FormSubmitEvent } from '@nuxt/ui'
import { addMemberSchema, roles, type AddMemberInput } from '#shared/schemas/workspaces'

const props = defineProps<{ workspaceId: string }>()
const emit = defineEmits<{ added: [] }>()
const open = defineModel<boolean>('open', { default: false })

const toast = useToast()
const state = reactive<AddMemberInput>({ email: '', role: 'member' })

async function onSubmit(event: FormSubmitEvent<AddMemberInput>) {
  try {
    await $fetch(`/api/workspaces/${props.workspaceId}/members`, { method: 'POST', body: event.data })
    state.email = ''
    open.value = false
    emit('added')
  } catch (error) {
    toast.add({ title: errorMessage(error), color: 'error' })
  }
}
</script>

<template>
  <UModal v-model:open="open" title="Add member" description="The person needs a Balise account.">
    <template #body>
      <UForm
        :schema="addMemberSchema"
        :state="state"
        class="space-y-4"
        @submit="onSubmit"
      >
        <UFormField label="Email" name="email">
          <UInput
            v-model="state.email"
            type="email"
            class="w-full"
            autofocus
          />
        </UFormField>
        <UFormField label="Role" name="role">
          <USelect v-model="state.role" :items="[...roles]" class="w-full" />
        </UFormField>
        <UButton type="submit" label="Add" />
      </UForm>
    </template>
  </UModal>
</template>
