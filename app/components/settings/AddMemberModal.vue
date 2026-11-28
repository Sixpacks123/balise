<script setup lang="ts">
import type { FormSubmitEvent } from '@nuxt/ui'
import { addMemberSchema, roles, type AddMemberInput } from '#shared/schemas/workspaces'

const open = defineModel<boolean>('open', { default: false })

const { invite } = useInvitations()
const { isOwner } = usePermissions()
const toast = useToast()
const state = reactive<AddMemberInput>({ email: '', role: 'member' })
const roleItems = computed(() => roles.filter(role => role !== 'owner' || isOwner.value))
const link = ref<{ url: string, emailSent: boolean }>()

watch(open, (value) => {
  if (value) {
    link.value = undefined
  }
})

async function onSubmit(event: FormSubmitEvent<AddMemberInput>) {
  try {
    const result = await invite(event.data)
    state.email = ''
    if (result.invited) {
      link.value = { url: result.url, emailSent: result.emailSent }
    } else {
      toast.add({ title: `${result.member.name} added`, color: 'success' })
      open.value = false
    }
  } catch (error) {
    toast.add({ title: errorMessage(error), color: 'error' })
  }
}
</script>

<template>
  <UModal v-model:open="open" title="Add member" description="People who already have an account are added right away. Others receive an invitation valid for 7 days.">
    <template #body>
      <UAlert
        v-if="link"
        color="success"
        variant="subtle"
        :title="link.emailSent ? 'Invitation sent by email' : 'Invitation created'"
        :description="link.emailSent ? 'You can also share this link:' : 'No email was sent. Share this link with the person:'"
      >
        <template #actions>
          <p class="font-mono text-xs break-all select-all">
            {{ link.url }}
          </p>
        </template>
      </UAlert>
      <UForm
        v-else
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
          <USelect v-model="state.role" :items="roleItems" class="w-full" />
        </UFormField>
        <UButton type="submit" label="Add" />
      </UForm>
    </template>
  </UModal>
</template>
