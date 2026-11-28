<script setup lang="ts">
import type { AuthFormField, FormSubmitEvent } from '@nuxt/ui'
import { registerSchema, type RegisterInput } from '#shared/schemas/auth'

definePageMeta({ layout: false })

const route = useRoute()
const invitationToken = route.query.invitation ? String(route.query.invitation) : undefined
const invitedEmail = route.query.email ? String(route.query.email) : undefined
const { register } = useAuth()
const { registration, passwordLogin } = useAuthMethods()
const closed = computed(() => passwordLogin.value === 'admins' || (!invitationToken && registration.value !== 'open'))
const error = ref('')

const fields: AuthFormField[] = [
  { name: 'name', type: 'text', label: 'Name', required: true },
  { name: 'email', type: 'email', label: 'Email', required: true, defaultValue: invitedEmail, disabled: !!invitedEmail },
  { name: 'password', type: 'password', label: 'Password', description: 'At least 8 characters', required: true }
]

async function onSubmit(event: FormSubmitEvent<RegisterInput>) {
  error.value = ''
  try {
    await register({ ...event.data, email: invitedEmail ?? event.data.email, invitationToken })
    await navigateTo('/')
  } catch (cause) {
    error.value = errorMessage(cause)
  }
}
</script>

<template>
  <div class="flex min-h-screen items-center justify-center p-4">
    <UPageCard class="w-full max-w-sm">
      <UAlert
        v-if="closed"
        color="neutral"
        variant="subtle"
        title="Registration is closed"
        :description="passwordLogin === 'admins' ? 'Sign in with single sign-on to create your account.' : registration === 'invite' ? 'Ask a workspace admin for an invitation.' : 'Ask the administrator of this instance for an account.'"
      />
      <ULink v-if="closed" to="/login" class="text-sm text-primary text-center">
        Back to sign in
      </ULink>
      <UAuthForm
        v-else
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
