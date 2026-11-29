<script setup lang="ts">
import { MotionConfig } from 'motion-v'
import { en, fr } from '@nuxt/ui/locale'

const uiLocales = { en, fr }
const { locale } = useI18n()
const colorMode = useColorMode()
const { name } = useInstance()
const online = useOnline()

const color = computed(() => colorMode.value === 'dark' ? '#1b1718' : 'white')

useHead({
  meta: [
    { key: 'theme-color', name: 'theme-color', content: color }
  ],
  link: [
    { rel: 'icon', href: '/favicon.ico', sizes: '48x48' },
    { rel: 'icon', href: '/favicon.svg', type: 'image/svg+xml' },
    { rel: 'apple-touch-icon', href: '/apple-touch-icon.png' },
    { rel: 'manifest', href: '/site.webmanifest' }
  ],
  htmlAttrs: {
    lang: locale
  },
  titleTemplate: title => title && title !== name.value ? `${title} · ${name.value}` : name.value
})

useSeoMeta({
  title: name,
  description: 'Gestion de projet self-hosted connectée à GitLab.',
  ogImage: `${useRequestURL().origin}/og-image.png`,
  twitterCard: 'summary_large_image'
})
</script>

<template>
  <UApp :locale="uiLocales[locale]">
    <NuxtLoadingIndicator />
    <UAlert
      v-if="!online"
      :title="$t('pwa.offline')"
      color="neutral"
      class="fixed bottom-4 inset-x-4 z-50 w-auto sm:w-fit sm:mx-auto"
    />

    <MotionConfig reduced-motion="user" :transition="spring">
      <NuxtLayout>
        <NuxtPage />
      </NuxtLayout>
    </MotionConfig>
  </UApp>
</template>
