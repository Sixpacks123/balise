<script setup lang="ts">
import type { AuthFormField, FormSubmitEvent } from '@nuxt/ui'
import { resetPasswordSchema } from '#shared/schemas/auth'

definePageMeta({ layout: false })

const route = useRoute()
const token = String(route.query.token ?? '')
const schema = resetPasswordSchema.omit({ token: true })
const { resetPassword } = useAuth()
const error = ref('')

const fields: AuthFormField[] = [
  { name: 'password', type: 'password', label: 'New password', description: 'At least 8 characters', required: true }
]

async function onSubmit(event: FormSubmitEvent<{ password: string }>) {
  error.value = ''
  try {
    const { signIn } = await resetPassword({ token, password: event.data.password })
    await navigateTo(signIn ? '/login' : '/')
  } catch (cause) {
    error.value = errorMessage(cause)
  }
}
</script>

<template>
  <div class="flex min-h-screen items-center justify-center p-4">
    <UPageCard class="w-full max-w-sm">
      <UAuthForm
        title="Choose a new password"
        :schema="schema"
        :fields="fields"
        :submit="{ label: 'Save password' }"
        @submit="onSubmit"
      >
        <template v-if="error" #validation>
          <UAlert color="error" :title="error">
            <template #description>
              <ULink to="/forgot-password" class="underline">
                Ask for a new link
              </ULink>
            </template>
          </UAlert>
        </template>
      </UAuthForm>
    </UPageCard>
  </div>
</template>
