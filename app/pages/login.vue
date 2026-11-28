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
  <div class="grid min-h-screen lg:grid-cols-2">
    <!-- eslint-disable-next-line better-tailwindcss/no-unknown-classes -- `dark` scopes the dark color tokens to this panel -->
    <div class="dark relative hidden items-center justify-center overflow-hidden bg-default lg:flex">
      <ClientOnly>
        <BitsGrainient
          class="absolute! inset-0"
          :colors="['#07070a', '#052E16', '#0e7490', '#6d28d9', '#07070a']"
          :speed="0.3"
          :grain-amount="0.06"
          :click-swirl="false"
        />
      </ClientOnly>
      <AuthOrbit class="absolute size-[min(90%,40rem)]" />
      <div class="relative flex flex-col items-center gap-3 text-highlighted">
        <ClientOnly>
          <BitsEchoText
            text="Balise"
            :echo-colors="['#00DC82', '#c084fc']"
            :tint="false"
            direction="diagonal"
            mode="entrance"
            :click-burst="false"
            font-size="5rem"
            color="#ffffff"
          />
        </ClientOnly>
        <BitsShinyText
          :text="t('auth.login.tagline')"
          class="text-sm"
          color="#a1a1aa"
          shine-color="#ffffff"
          :speed="3"
        />
      </div>
    </div>
    <div class="flex items-center justify-center p-6">
      <div class="w-full max-w-sm">
        <UAuthForm
          v-if="needsCode"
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
  </div>
</template>
