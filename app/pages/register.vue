<script setup lang="ts">
import type { AuthFormField, FormSubmitEvent } from '@nuxt/ui'
import { registerSchema, type RegisterInput } from '#shared/schemas/auth'

definePageMeta({ layout: false })

const route = useRoute()
const invitationToken = route.query.invitation ? String(route.query.invitation) : undefined
const invitedEmail = route.query.email ? String(route.query.email) : undefined
const { t } = useI18n()
const { register } = useAuth()
const { registration, passwordLogin } = useAuthMethods()
const closed = computed(() => passwordLogin.value === 'admins' || (!invitationToken && registration.value !== 'open'))
const error = ref('')

const fields = computed<AuthFormField[]>(() => [
  { name: 'name', type: 'text', label: t('common.name'), required: true },
  { name: 'email', type: 'email', label: t('common.email'), required: true, defaultValue: invitedEmail, disabled: !!invitedEmail },
  { name: 'password', type: 'password', label: t('common.password'), description: t('auth.passwordRule'), required: true }
])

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
        :title="t('auth.register.closed')"
        :description="passwordLogin === 'admins' ? t('auth.register.closedSso') : registration === 'invite' ? t('auth.register.closedInvite') : t('auth.register.closedAdmin')"
      />
      <ULink v-if="closed" to="/login" class="text-sm text-primary text-center">
        {{ t('auth.backToSignIn') }}
      </ULink>
      <UAuthForm
        v-else
        :title="t('auth.register.title')"
        :schema="registerSchema"
        :fields="fields"
        :submit="{ label: t('auth.register.submit') }"
        @submit="onSubmit"
      >
        <template #description>
          {{ t('auth.register.already') }} <ULink to="/login" class="text-primary">{{ t('auth.register.signIn') }}</ULink>
        </template>
        <template v-if="error" #validation>
          <UAlert color="error" :title="error" />
        </template>
      </UAuthForm>
    </UPageCard>
  </div>
</template>
