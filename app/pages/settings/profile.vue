<script setup lang="ts">
import type { FormSubmitEvent } from '@nuxt/ui'
import { updateProfileSchema, type UpdateProfileInput } from '#shared/schemas/auth'

const { profile, update } = useProfile()
const { logout } = useAuth()
const toast = useToast()

const state = reactive<UpdateProfileInput>({ name: '', email: '' })
watch(profile, (value) => {
  if (value) {
    Object.assign(state, { name: value.name, email: value.email })
  }
}, { immediate: true })

async function onProfile(event: FormSubmitEvent<UpdateProfileInput>) {
  try {
    await update(event.data)
    toast.add({ title: 'Profile updated', color: 'success' })
  } catch (error) {
    toast.add({ title: errorMessage(error), color: 'error' })
  }
}
</script>

<template>
  <div class="space-y-6">
    <UForm :schema="updateProfileSchema" :state="state" @submit="onProfile">
      <UPageCard
        title="Profile"
        description="Your name and email, visible to the members of your workspaces."
        variant="naked"
        orientation="horizontal"
        class="mb-4"
      >
        <UButton
          type="submit"
          label="Save changes"
          color="neutral"
          class="w-fit lg:ms-auto"
        />
      </UPageCard>

      <UPageCard variant="subtle">
        <UFormField
          name="name"
          label="Name"
          required
          class="flex max-sm:flex-col justify-between items-start gap-4"
        >
          <UInput v-model="state.name" autocomplete="name" />
        </UFormField>
        <USeparator />
        <UFormField
          name="email"
          label="Email"
          description="Used to sign in."
          required
          class="flex max-sm:flex-col justify-between items-start gap-4"
        >
          <UInput v-model="state.email" type="email" autocomplete="email" />
        </UFormField>
      </UPageCard>
    </UForm>

    <UPageCard
      title="Session"
      description="Sign out of Balise on this device."
      variant="subtle"
      orientation="horizontal"
    >
      <UButton
        label="Log out"
        icon="i-lucide-log-out"
        color="neutral"
        variant="outline"
        class="w-fit lg:ms-auto"
        @click="logout"
      />
    </UPageCard>
  </div>
</template>
