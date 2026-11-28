<script setup lang="ts">
import type { AuthFormField, FormSubmitEvent } from '@nuxt/ui'
import { loginSchema, type LoginInput } from '#shared/schemas/auth'

definePageMeta({ layout: false })

const { fetch: refreshSession } = useUserSession()
const error = ref('')

const fields: AuthFormField[] = [
  { name: 'email', type: 'email', label: 'Email', required: true },
  { name: 'password', type: 'password', label: 'Password', required: true }
]

async function onSubmit(event: FormSubmitEvent<LoginInput>) {
  error.value = ''
  try {
    await $fetch('/api/auth/login', { method: 'POST', body: event.data })
    await refreshSession()
    await navigateTo('/')
  } catch (cause) {
    error.value = errorMessage(cause)
  }
}
</script>

<template>
  <div class="flex min-h-screen items-center justify-center p-4">
    <UPageCard class="w-full max-w-sm">
      <UAuthForm
        title="Sign in to Balise"
        :schema="loginSchema"
        :fields="fields"
        :submit="{ label: 'Sign in' }"
        @submit="onSubmit"
      >
        <template #description>
          No account yet? <ULink to="/register" class="text-primary">Create one</ULink>
        </template>
        <template v-if="error" #validation>
          <UAlert color="error" :title="error" />
        </template>
      </UAuthForm>
    </UPageCard>
  </div>
</template>
