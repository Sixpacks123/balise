<script setup lang="ts">
import type { AuthFormField, FormSubmitEvent } from '@nuxt/ui'
import { loginSchema, twoFactorCodeSchema, type LoginInput, type TwoFactorCodeInput } from '#shared/schemas/auth'

definePageMeta({ layout: false })

const route = useRoute()
const redirect = computed(() => {
  const target = String(route.query.redirect ?? '')
  return target.startsWith('/') && !target.startsWith('//') ? target : '/'
})
const { t } = useI18n()
const { login, verifySecondFactor } = useAuth()
const { registration, passwordLogin, providers } = useAuthMethods()
const error = ref(route.query.error ? String(route.query.error) : '')
const needsCode = ref(route.query.step === 'two-factor')

const providerIcons: Record<string, string> = { gitlab: 'i-lucide-gitlab', oidc: 'i-lucide-key-round' }
const providerButtons = computed(() => providers.value.map(provider => ({
  label: t('auth.login.continueWith', { provider: provider.label }),
  icon: providerIcons[provider.id],
  color: 'neutral' as const,
  variant: 'subtle' as const,
  to: `/auth/${provider.id}`,
  external: true
})))

const codeFields = computed<AuthFormField[]>(() => [
  { name: 'code', type: 'text', label: t('auth.twoFactor.code'), placeholder: t('auth.twoFactor.placeholder'), required: true }
])

const fields = computed<AuthFormField[]>(() => [
  { name: 'email', type: 'email', label: t('common.email'), required: true },
  { name: 'password', type: 'password', label: t('common.password'), required: true }
])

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
  <div class="flex min-h-screen items-center justify-center px-6 py-16">
    <div class="w-full max-w-md space-y-12">
      <div>
        <BitsShuffle
          text="Balise"
          tag="h1"
          text-align="left"
          class="text-7xl font-bold tracking-tighter text-highlighted sm:text-8xl"
          :shuffle-times="2"
          :duration="0.4"
          :stagger="0.05"
        />
        <p class="mt-4 text-xl text-muted">
          {{ t('auth.login.tagline') }}
        </p>
      </div>
      <UAuthForm
        v-if="needsCode"
        :ui="{ header: 'text-start' }"
        :title="t('auth.twoFactor.title')"
        :description="t('auth.twoFactor.description')"
        :schema="twoFactorCodeSchema"
        :fields="codeFields"
        :submit="{ label: t('auth.twoFactor.submit') }"
        @submit="onCode"
      >
        <template v-if="error" #validation>
          <UAlert color="error" :title="error" />
        </template>
      </UAuthForm>
      <UAuthForm
        v-else
        :ui="{ header: 'text-start' }"
        :title="t('auth.login.title')"
        :schema="loginSchema"
        :fields="fields"
        :providers="providerButtons"
        :separator="passwordLogin === 'admins' ? t('auth.login.orAdmins') : t('auth.login.or')"
        :submit="{ label: t('auth.login.submit') }"
        @submit="onSubmit"
      >
        <template v-if="registration !== 'closed' && passwordLogin === 'all'" #description>
          {{ t('auth.login.noAccount') }} <ULink to="/register" class="text-primary">{{ t('auth.login.createOne') }}</ULink>
        </template>
        <template #password-hint>
          <ULink to="/forgot-password" class="text-primary font-medium" tabindex="-1">
            {{ t('auth.login.forgot') }}
          </ULink>
        </template>
        <template v-if="error" #validation>
          <UAlert color="error" :title="error" />
        </template>
      </UAuthForm>
    </div>
  </div>
</template>
