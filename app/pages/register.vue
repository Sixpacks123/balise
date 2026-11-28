<script setup lang="ts">
import type { AuthFormField, FormSubmitEvent } from '@nuxt/ui'
import { registerSchema, type RegisterInput } from '#shared/schemas/auth'

definePageMeta({ layout: false })

const { fetch: refreshSession } = useUserSession()
const error = ref('')

const fields: AuthFormField[] = [
  { name: 'name', type: 'text', label: 'Name', required: true },
  { name: 'email', type: 'email', label: 'Email', required: true },
  { name: 'password', type: 'password', label: 'Password', description: 'At least 8 characters', required: true }
]

async function onSubmit(event: FormSubmitEvent<RegisterInput>) {
  error.value = ''
  try {
    await $fetch('/api/auth/register', { method: 'POST', body: event.data })
    await refreshSession()
    await navigateTo('/')
  } catch {
    error.value = 'This email is already registered'
  }
}
</script>

<template>
  <div class="flex min-h-screen items-center justify-center p-4">
    <UPageCard class="w-full max-w-sm">
      <UAuthForm
        title="Create your account"
        :schema="registerSchema"
        :fields="fields"
        :submit="{ label: 'Create account' }"
        @submit="onSubmit"
      >
        <template #description>
          Already registered? <ULink to="/login" class="text-primary">Sign in</ULink>
        </template>
        <template v-if="error" #validation>
          <UAlert color="error" :title="error" />
        </template>
      </UAuthForm>
    </UPageCard>
  </div>
</template>
