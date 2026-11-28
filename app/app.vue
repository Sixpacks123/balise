<script setup lang="ts">
import { MotionConfig } from 'motion-v'
import * as uiLocales from '@nuxt/ui/locale'

const { locale } = useI18n()
const colorMode = useColorMode()
const { name } = useInstance()

const color = computed(() => colorMode.value === 'dark' ? '#1b1718' : 'white')

useHead({
  meta: [
    { charset: 'utf-8' },
    { name: 'viewport', content: 'width=device-width, initial-scale=1' },
    { key: 'theme-color', name: 'theme-color', content: color }
  ],
  link: [
    { rel: 'icon', href: '/favicon.ico' }
  ],
  htmlAttrs: {
    lang: locale
  },
  titleTemplate: title => title && title !== name.value ? `${title} · ${name.value}` : name.value
})

useSeoMeta({
  title: name,
  description: 'Gestion de projet self-hosted connectée à GitLab.'
})
</script>

<template>
  <UApp :locale="uiLocales[locale]">
    <NuxtLoadingIndicator />

    <MotionConfig reduced-motion="user" :transition="spring">
      <NuxtLayout>
        <NuxtPage />
      </NuxtLayout>
    </MotionConfig>
  </UApp>
</template>
