<script setup lang="ts">
import type { AuthFormField, FormSubmitEvent } from '@nuxt/ui'
import { loginSchema, twoFactorCodeSchema, type LoginInput, type TwoFactorCodeInput } from '#shared/schemas/auth'

definePageMeta({ layout: false })

const route = useRoute()
const redirect = computed(() => {
  const target = String(route.query.redirect ?? '')
  return target.startsWith('/') && !target.startsWith('//') ? target : '/'
})
const { login, verifySecondFactor } = useAuth()
const error = ref('')
const needsCode = ref(false)

const codeFields: AuthFormField[] = [
  { name: 'code', type: 'text', label: 'Code', placeholder: '123456 or a recovery code', required: true }
]

const fields: AuthFormField[] = [
  { name: 'email', type: 'email', label: 'Email', required: true },
  { name: 'password', type: 'password', label: 'Password', required: true }
]

async function onSubmit(event: FormSubmitEvent<LoginInput>) {
  error.value = ''
  try {
    const { twoFactor } = await login(event.data)
    if (twoFactor) {
      needsCode.value = true
      return
    }
    await navigateTo(redirect.value)
  } catch (cause) {
    error.value = errorMessage(cause)
  }
}

async function onCode(event: FormSubmitEvent<TwoFactorCodeInput>) {
  error.value = ''
  try {
    await verifySecondFactor(event.data.code)
    await navigateTo(redirect.value)
  } catch (cause) {
    error.value = errorMessage(cause)
  }
}
</script>

<template>
  <div class="flex min-h-screen items-center justify-center p-4">
    <UPageCard class="w-full max-w-sm">
      <UAuthForm
        v-if="needsCode"
        title="Two-factor authentication"
        description="Enter the code from your authenticator app, or one of your recovery codes."
        :schema="twoFactorCodeSchema"
        :fields="codeFields"
        :submit="{ label: 'Verify' }"
        @submit="onCode"
      >
        <template v-if="error" #validation>
          <UAlert color="error" :title="error" />
        </template>
      </UAuthForm>
      <UAuthForm
        v-else
        title="Sign in to Balise"
        :schema="loginSchema"
        :fields="fields"
        :submit="{ label: 'Sign in' }"
        @submit="onSubmit"
      >
        <template #description>
          No account yet? <ULink to="/register" class="text-primary">Create one</ULink>
        </template>
        <template #password-hint>
          <ULink to="/forgot-password" class="text-primary font-medium" tabindex="-1">
            Forgot password?
          </ULink>
        </template>
        <template v-if="error" #validation>
          <UAlert color="error" :title="error" />
        </template>
      </UAuthForm>
    </UPageCard>
  </div>
</template>
