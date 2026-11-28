<script setup lang="ts">
import type { AuthFormField, FormSubmitEvent } from '@nuxt/ui'
import { forgotPasswordSchema, type ForgotPasswordInput } from '#shared/schemas/auth'

definePageMeta({ layout: false })

const { t } = useI18n()
const { requestPasswordReset } = useAuth()
const sent = ref(false)
const error = ref('')

const fields = computed<AuthFormField[]>(() => [
  { name: 'email', type: 'email', label: t('common.email'), required: true }
])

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
        :title="t('auth.forgot.sentTitle')"
        :description="t('auth.forgot.sentDescription')"
      />
      <UAuthForm
        v-else
        :title="t('auth.forgot.title')"
        :description="t('auth.forgot.description')"
        :schema="forgotPasswordSchema"
        :fields="fields"
        :submit="{ label: t('auth.forgot.submit') }"
        @submit="onSubmit"
      >
        <template v-if="error" #validation>
          <UAlert color="error" :title="error" />
        </template>
      </UAuthForm>
      <ULink to="/login" class="text-sm text-primary text-center">
        {{ t('auth.backToSignIn') }}
      </ULink>
    </UPageCard>
  </div>
</template>
