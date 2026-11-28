<script setup lang="ts">
import type { FormSubmitEvent } from '@nuxt/ui'
import { changePasswordSchema, updateProfileSchema, type ChangePasswordInput, type UpdateProfileInput } from '#shared/schemas/auth'

const { profile, update, changePassword } = useProfile()
const { logout } = useAuth()
const toast = useToast()

const state = reactive<UpdateProfileInput>({ name: '', email: '' })
watch(profile, (value) => {
  if (value) {
    Object.assign(state, { name: value.name, email: value.email })
  }
}, { immediate: true })

const password = reactive<ChangePasswordInput>({ currentPassword: '', newPassword: '' })

async function onProfile(event: FormSubmitEvent<UpdateProfileInput>) {
  try {
    await update(event.data)
    toast.add({ title: 'Profile updated', color: 'success' })
  } catch (error) {
    toast.add({ title: errorMessage(error), color: 'error' })
  }
}

async function onPassword(event: FormSubmitEvent<ChangePasswordInput>) {
  try {
    await changePassword(event.data)
    Object.assign(password, { currentPassword: '', newPassword: '' })
    toast.add({ title: 'Password changed', color: 'success' })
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

    <UPageCard title="Password" description="Confirm your current password before choosing a new one." variant="subtle">
      <UForm
        :schema="changePasswordSchema"
        :state="password"
        class="flex flex-col gap-4 max-w-xs"
        @submit="onPassword"
      >
        <UFormField name="currentPassword">
          <UInput
            v-model="password.currentPassword"
            type="password"
            placeholder="Current password"
            autocomplete="current-password"
            class="w-full"
          />
        </UFormField>
        <UFormField name="newPassword">
          <UInput
            v-model="password.newPassword"
            type="password"
            placeholder="New password"
            autocomplete="new-password"
            class="w-full"
          />
        </UFormField>
        <UButton
          type="submit"
          label="Change password"
          color="neutral"
          class="w-fit"
        />
      </UForm>
    </UPageCard>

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
