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
const hero = computed(() => [
  { text: t('auth.login.landing.hero.plan'), color: 'text-secondary' },
  { text: t('auth.login.landing.hero.ship'), color: 'text-accent' },
  { text: t('auth.login.landing.hero.repeat'), color: 'text-pop' }
])
const lines = computed(() => [t('auth.login.landing.lines.one'), t('auth.login.landing.lines.two'), t('auth.login.landing.lines.three')])
const features = computed(() => ['projects', 'tasks', 'agents', 'epics', 'releases', 'gitlab'].map(key => t(`auth.login.landing.features.${key}`)).join(' ✦ '))
const stickers = computed(() => [
  { text: t('auth.login.landing.stickers.agent'), icon: 'i-lucide-bot', look: 'bg-info text-inverted rotate-2', position: 'left-[48%] top-[0%]' },
  { text: t('auth.login.landing.stickers.task'), icon: 'i-lucide-circle-dot', look: 'bg-secondary text-inverted -rotate-6', position: 'left-[45%] top-[16%]' },
  { text: t('auth.login.landing.stickers.mr'), icon: 'i-lucide-git-merge', look: 'bg-accent text-inverted rotate-3', position: 'left-[54%] top-[30%]' },
  { text: t('auth.login.landing.stickers.pipeline'), icon: 'i-lucide-circle-check', look: 'bg-success text-inverted -rotate-2', position: 'left-[46%] top-[44%]' },
  { text: t('auth.login.landing.stickers.release'), icon: 'i-lucide-rocket', look: 'bg-pop text-inverted rotate-6', position: 'left-[55%] top-[58%]' },
  { text: t('auth.login.landing.stickers.epic'), icon: 'i-lucide-layers', look: 'bg-inverted text-inverted -rotate-3', position: 'left-[46%] top-[73%]' },
  { text: t('auth.login.landing.stickers.cycle'), icon: 'i-lucide-refresh-cw', look: 'bg-warning text-inverted rotate-3', position: 'left-[54%] top-[88%]' }
])
const glows = [
  '-top-40 -left-32 size-[38rem] bg-secondary/15 dark:bg-secondary/10',
  'top-1/3 -right-40 size-[32rem] bg-pop/10 dark:bg-pop/15',
  '-bottom-48 left-1/3 size-[30rem] bg-accent/10 dark:bg-accent/15'
]
const look = {
  backdrop: 'bg-linear-to-br from-secondary via-pop to-accent',
  welcome: 'bg-accent'
}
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
  { name: 'code', type: 'text', label: t('auth.twoFactor.code'), placeholder: t('auth.twoFactor.placeholder'), icon: 'i-lucide-shield-check', size: 'xl', variant: 'subtle', required: true }
])

const fields = computed<AuthFormField[]>(() => [
  { name: 'email', type: 'email', label: t('common.email'), icon: 'i-lucide-at-sign', size: 'xl', variant: 'subtle', required: true },
  { name: 'password', type: 'password', label: t('common.password'), icon: 'i-lucide-lock-keyhole', size: 'xl', variant: 'subtle', required: true }
])
const formUi = { header: 'text-start', title: 'font-display text-3xl', root: 'gap-6', providers: 'gap-2' }
const submit = computed(() => ({ size: 'xl' as const, color: 'secondary' as const, trailingIcon: 'i-lucide-arrow-right', class: 'shadow-lg shadow-secondary/30', ui: { label: 'grow ps-5 text-center' } }))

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
  <div class="relative isolate flex min-h-dvh flex-col overflow-hidden bg-default font-display lg:h-dvh dark:bg-black">
    <div class="pointer-events-none absolute inset-0 -z-20" aria-hidden="true">
      <div
        v-for="glow in glows"
        :key="glow"
        class="absolute rounded-full blur-3xl"
        :class="glow"
      />
    </div>
    <ClientOnly>
      <BitsDotGrid
        class-name="absolute! inset-0 -z-10"
        :base-color="dark ? '#26242c' : '#ede9fe'"
        active-color="#8b5cf6"
        :dot-size="3"
        :gap="30"
        :proximity="140"
        :glow="0"
      />
    </ClientOnly>

    <header class="flex items-center justify-between px-6 pt-6 sm:px-10 sm:pt-8">
      <AppLogo class="h-9" />
      <p class="hidden rounded-full bg-elevated/80 px-4 py-1.5 text-sm text-muted backdrop-blur sm:block">
        {{ t('auth.login.landing.kicker') }}
      </p>
    </header>

    <main class="relative grid min-h-0 flex-1 items-center gap-12 px-6 py-8 sm:px-10 lg:grid-cols-12 lg:py-4">
      <div class="pointer-events-none absolute inset-y-4 inset-x-0 hidden lg:block">
        <BitsAnimatedContent
          v-for="(sticker, index) in stickers"
          :key="sticker.text"
          trigger="mount"
          :distance="60"
          :scale="0.6"
          :delay="0.9 + index * 0.12"
          class-name="pointer-events-auto absolute"
          :class="sticker.position"
        >
          <BitsMagnet
            :padding="80"
            :magnet-strength="3"
            :tilt="8"
            :scale="1.06"
          >
            <span class="flex items-center gap-2 rounded-full px-4 py-2 text-base font-medium whitespace-nowrap shadow-lg" :class="sticker.look">
              <UIcon :name="sticker.icon" class="size-4" />
              {{ sticker.text }}
            </span>
          </BitsMagnet>
        </BitsAnimatedContent>
      </div>

      <div class="relative lg:col-span-6">
        <BitsShuffle
          v-for="(word, index) in hero"
          :key="word.text"
          :text="word.text"
          tag="h1"
          text-align="left"
          class="text-[clamp(3.5rem,min(9vw,14vh),8.5rem)] leading-[0.95] font-bold tracking-tight whitespace-nowrap"
          :class="word.color"
          :shuffle-times="3"
          :duration="0.45"
          :stagger="0.04"
          :max-delay="index * 0.25"
        />
        <div class="mt-6 h-8">
          <BitsTextType
            :text="lines"
            as="p"
            class-name="text-xl text-toned sm:text-2xl"
            :typing-speed="35"
            :pause-duration="2600"
            cursor-style="character"
            cursor-character="●"
            cursor-class-name="text-secondary"
            :initial-delay="900"
          />
        </div>
      </div>

      <BitsAnimatedContent
        trigger="mount"
        :distance="60"
        :delay="0.4"
        :scale="0.95"
        class-name="relative lg:col-span-4 lg:col-start-9"
      >
        <div class="group relative">
          <div class="absolute inset-0 translate-x-2 translate-y-3 rotate-3 rounded-[2rem] opacity-90 transition-transform duration-500 group-focus-within:rotate-0 group-hover:rotate-5" :class="look.backdrop" aria-hidden="true" />
          <div class="relative rounded-[2rem] bg-default/90 p-8 font-sans shadow-2xl ring-1 shadow-secondary/20 ring-default backdrop-blur-xl">
            <span class="absolute -top-4 left-7 flex -rotate-3 items-center gap-1.5 rounded-full px-3.5 py-1 font-display text-sm font-medium text-inverted shadow-md transition-transform group-hover:-rotate-6" :class="look.welcome">
              <UIcon name="i-lucide-hand" class="size-4 origin-bottom group-hover:animate-wiggle" />
              {{ t('auth.login.welcome') }}
            </span>
            <UAuthForm
              v-if="needsCode"
              :ui="formUi"
              :title="t('auth.twoFactor.title')"
              :description="t('auth.twoFactor.description')"
              :schema="twoFactorCodeSchema"
              :fields="codeFields"
              :submit="{ ...submit, label: t('auth.twoFactor.submit') }"
              @submit="onCode"
            >
              <template v-if="error" #validation>
                <UAlert
                  color="error"
                  variant="subtle"
                  icon="i-lucide-circle-alert"
                  :title="error"
                />
              </template>
            </UAuthForm>
            <UAuthForm
              v-else
              :ui="formUi"
              :title="t('auth.login.title')"
              :schema="loginSchema"
              :fields="fields"
              :providers="providerButtons"
              :separator="passwordLogin === 'admins' ? t('auth.login.orAdmins') : t('auth.login.or')"
              :submit="{ ...submit, label: t('auth.login.submit') }"
              @submit="onSubmit"
            >
              <template v-if="registration !== 'closed' && passwordLogin === 'all'" #description>
                {{ t('auth.login.noAccount') }} <ULink to="/register" class="font-medium text-secondary">{{ t('auth.login.createOne') }}</ULink>
              </template>
              <template #password-hint>
                <ULink to="/forgot-password" class="font-medium text-secondary" tabindex="-1">
                  {{ t('auth.login.forgot') }}
                </ULink>
              </template>
              <template v-if="error" #validation>
                <UAlert
                  color="error"
                  variant="subtle"
                  icon="i-lucide-circle-alert"
                  :title="error"
                />
              </template>
            </UAuthForm>
          </div>
        </div>
      </BitsAnimatedContent>
    </main>

    <ClientOnly>
      <BitsCurvedLoop
        :marquee-text="features"
        shape="wave"
        :curve-amount="120"
        :speed="1.2"
        :font-size="64"
        :font-weight="600"
        separator="✦"
        color="#a78bfa"
        separator-color="#fb923c"
        class-name="font-display shrink-0"
      />
    </ClientOnly>
  </div>
</template>
