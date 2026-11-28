<script setup lang="ts">
import type { AuthFormField, FormSubmitEvent } from '@nuxt/ui'
import { loginSchema, type LoginInput } from '#shared/schemas/auth'

definePageMeta({ layout: false })

const route = useRoute()
const redirect = computed(() => {
  const target = String(route.query.redirect ?? '')
  return target.startsWith('/') && !target.startsWith('//') ? target : '/'
})
const { login } = useAuth()
const error = ref('')
const colorMode = useColorMode()

const fields: AuthFormField[] = [
  { name: 'email', type: 'email', label: 'Email', required: true },
  { name: 'password', type: 'password', label: 'Password', required: true }
]

async function onSubmit(event: FormSubmitEvent<LoginInput>) {
  error.value = ''
  try {
    await login(event.data)
    await navigateTo(redirect.value)
  } catch (cause) {
    error.value = errorMessage(cause)
  }
}
</script>

<template>
  <div class="relative flex min-h-screen flex-col items-center justify-center gap-6 overflow-hidden p-4">
    <ClientOnly>
      <BitsGrainient
        class="absolute! inset-0"
        :colors="colorMode.value === 'light' ? ['#EFFDF5', '#B3F5D1', '#75EDAE', '#00C16A', '#D9FBE8'] : ['#052E16', '#007F45', '#00C16A', '#016538', '#09090b']"
        :light-mode="colorMode.value === 'light'"
        :speed="0.4"
        :grain-amount="0.05"
        :click-swirl="false"
      />
    </ClientOnly>
    <div class="relative text-center">
      <p class="text-5xl font-bold tracking-tight">
        <BitsGradientText :colors="['#00DC82', '#00A155', '#75EDAE']" :animation-speed="6">
          Balise
        </BitsGradientText>
      </p>
      <BitsShinyText
        text="Projects, tasks and releases, in real time."
        class="mt-2 text-sm"
        :color="colorMode.value === 'light' ? '#52525b' : '#a1a1aa'"
        :shine-color="colorMode.value === 'light' ? '#18181b' : '#ffffff'"
        :speed="3"
      />
    </div>
    <UPageCard class="relative w-full max-w-sm bg-default/80 backdrop-blur">
      <UAuthForm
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
