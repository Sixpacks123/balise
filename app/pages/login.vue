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
const colorMode = useColorMode()
const dark = computed(() => colorMode.value === 'dark')
const hero = computed(() => [t('auth.login.landing.hero.plan'), t('auth.login.landing.hero.ship'), t('auth.login.landing.hero.repeat')])
const lines = computed(() => [t('auth.login.landing.lines.one'), t('auth.login.landing.lines.two'), t('auth.login.landing.lines.three')])
const features = computed(() => ['projects', 'tasks', 'releases', 'gitlab'].map(key => t(`auth.login.landing.features.${key}`)))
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
  <div class="relative isolate flex min-h-screen flex-col overflow-hidden bg-default">
    <ClientOnly>
      <BitsDotGrid
        class-name="absolute! inset-0 -z-10"
        :base-color="dark ? '#27272a' : '#e4e4e7'"
        :active-color="dark ? '#ffffff' : '#09090b'"
        :dot-size="2"
        :gap="28"
        :proximity="120"
        :glow="0"
      />
    </ClientOnly>

    <header class="grid grid-cols-12 gap-6 px-6 pt-6 text-sm sm:px-10 sm:pt-8">
      <p class="col-span-6 font-bold tracking-tight text-highlighted sm:col-span-3">
        Balise
      </p>
      <BitsScrambledText class-name="hidden text-muted sm:col-span-6 sm:block" :radius="80" scramble-chars="·/">
        {{ t('auth.login.landing.kicker') }}
      </BitsScrambledText>
      <p class="col-span-6 text-end text-muted tabular-nums sm:col-span-3">
        {{ t('auth.login.landing.index') }}
      </p>
    </header>

    <main class="grid flex-1 grid-cols-12 items-end gap-x-6 gap-y-12 px-6 py-12 sm:px-10">
      <div class="col-span-12 lg:col-span-8">
        <BitsShuffle
          v-for="(word, index) in hero"
          :key="word"
          :text="word"
          tag="h1"
          text-align="left"
          class="text-[clamp(3.5rem,11vw,10rem)] leading-[0.88] font-bold tracking-tighter text-highlighted"
          :shuffle-times="3"
          :duration="0.45"
          :stagger="0.04"
          :max-delay="index * 0.25"
        />
        <div class="mt-8 h-7">
          <BitsTextType
            :text="lines"
            as="p"
            class-name="text-lg text-muted sm:text-xl"
            :typing-speed="35"
            :pause-duration="2600"
            cursor-style="block"
            :initial-delay="900"
          />
        </div>
      </div>

      <BitsAnimatedContent
        trigger="mount"
        :distance="40"
        :delay="0.5"
        :blur="6"
        class-name="col-span-12 sm:col-span-8 sm:col-start-3 lg:col-span-4 lg:col-start-9"
      >
        <UAuthForm
          v-if="needsCode"
          :ui="{ header: 'text-start' }"
          :title="t('auth.twoFactor.title')"
          :description="t('auth.twoFactor.description')"
          :schema="twoFactorCodeSchema"
          :fields="codeFields"
          :submit="{ label: t('auth.twoFactor.submit'), color: 'neutral' }"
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
          :submit="{ label: t('auth.login.submit'), color: 'neutral' }"
          @submit="onSubmit"
        >
          <template v-if="registration !== 'closed' && passwordLogin === 'all'" #description>
            {{ t('auth.login.noAccount') }} <ULink to="/register" class="text-highlighted underline underline-offset-4">{{ t('auth.login.createOne') }}</ULink>
          </template>
          <template #password-hint>
            <ULink to="/forgot-password" class="text-highlighted underline underline-offset-4" tabindex="-1">
              {{ t('auth.login.forgot') }}
            </ULink>
          </template>
          <template v-if="error" #validation>
            <UAlert color="error" :title="error" />
          </template>
        </UAuthForm>
      </BitsAnimatedContent>
    </main>

    <footer class="grid grid-cols-12 gap-6 px-6 pb-6 text-sm sm:px-10 sm:pb-8">
      <BitsScrambledText
        v-for="(feature, index) in features"
        :key="feature"
        class-name="col-span-6 text-muted sm:col-span-3"
        :radius="60"
        scramble-chars="·/"
        :intro="false"
      >
        {{ `${String(index + 1).padStart(2, '0')} ${feature}` }}
      </BitsScrambledText>
    </footer>
  </div>
</template>
