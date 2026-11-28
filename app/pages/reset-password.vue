<script setup lang="ts">
import type { AuthFormField, FormSubmitEvent } from '@nuxt/ui'
import { resetPasswordSchema } from '#shared/schemas/auth'

definePageMeta({ layout: false })

const route = useRoute()
const token = String(route.query.token ?? '')
const schema = resetPasswordSchema.omit({ token: true })
const { t } = useI18n()
const { resetPassword } = useAuth()
const error = ref('')

const fields = computed<AuthFormField[]>(() => [
  { name: 'password', type: 'password', label: t('auth.reset.password'), description: t('auth.passwordRule'), required: true }
])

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
        :title="t('auth.reset.title')"
        :schema="schema"
        :fields="fields"
        :submit="{ label: t('auth.reset.submit') }"
        @submit="onSubmit"
      >
        <template v-if="error" #validation>
          <UAlert color="error" :title="error">
            <template #description>
              <ULink to="/forgot-password" class="underline">
                {{ t('auth.reset.newLink') }}
              </ULink>
            </template>
          </UAlert>
        </template>
      </UAuthForm>
    </UPageCard>
  </div>
</template>
