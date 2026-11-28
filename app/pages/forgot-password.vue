<script setup lang="ts">
import type { AuthFormField, FormSubmitEvent } from '@nuxt/ui'
import { forgotPasswordSchema, type ForgotPasswordInput } from '#shared/schemas/auth'

definePageMeta({ layout: false })

const { requestPasswordReset } = useAuth()
const sent = ref(false)
const error = ref('')

const fields: AuthFormField[] = [
  { name: 'email', type: 'email', label: 'Email', required: true }
]

async function onSubmit(event: FormSubmitEvent<ForgotPasswordInput>) {
  error.value = ''
  try {
    await requestPasswordReset(event.data.email)
    sent.value = true
  } catch (cause) {
    error.value = errorMessage(cause)
  }
}
</script>

<template>
  <div class="flex min-h-screen items-center justify-center p-4">
    <UPageCard class="w-full max-w-sm">
      <UAlert
        v-if="sent"
        color="success"
        variant="subtle"
        title="Check your inbox"
        description="If an account exists for this email, we sent a link to reset the password. It expires in one hour."
      />
      <UAuthForm
        v-else
        title="Forgot your password?"
        description="We will email you a link to choose a new one."
        :schema="forgotPasswordSchema"
        :fields="fields"
        :submit="{ label: 'Send reset link' }"
        @submit="onSubmit"
      >
        <template v-if="error" #validation>
          <UAlert color="error" :title="error" />
        </template>
      </UAuthForm>
      <ULink to="/login" class="text-sm text-primary text-center">
        Back to sign in
      </ULink>
    </UPageCard>
  </div>
</template>
