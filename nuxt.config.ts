// https://nuxt.com/docs/api/configuration/nuxt-config
import { fileURLToPath } from 'node:url'

export default defineNuxtConfig({
  modules: [
    '@nuxt/eslint',
    '@nuxt/ui',
    '@nuxtjs/i18n',
    '@vueuse/nuxt',
    'nuxt-auth-utils'
  ],

  devtools: {
    enabled: true
  },

  css: ['~/assets/css/main.css'],

  ui: {
    eslint: {
      rules: {
        'no-unknown-classes': 'error',
        'no-conflicting-classes': 'error',
        'no-palette-colors': 'error'
      }
    }
  },

  runtimeConfig: {
    databaseUrl: '',
    appUrl: '',
    smtp: {
      url: '',
      from: 'Balise <balise@localhost>'
    },
    gitlab: {
      url: '',
      token: '',
      webhookSecret: ''
    }
  },

  routeRules: {
    '/settings': { redirect: '/settings/general' }
  },

  compatibilityDate: '2026-06-30',

  nitro: {
    experimental: {
      websocket: true,
      tasks: true
    },
    scheduledTasks: {
      '*/15 * * * *': ['gitlab:sync'],
      '* * * * *': ['reminders:send']
    },
    publicAssets: [
      { dir: fileURLToPath(new URL('./node_modules/swagger-ui-dist', import.meta.url)), baseURL: '/swagger-ui', maxAge: 60 * 60 * 24 }
    ]
  },

  eslint: {
    config: {
      stylistic: {
        commaDangle: 'never',
        braceStyle: '1tbs'
      }
    }
  },

  i18n: {
    locales: [
      { code: 'en', language: 'en-US', name: 'English', file: 'en.json' },
      { code: 'fr', language: 'fr-FR', name: 'Français', file: 'fr.json' }
    ],
    defaultLocale: 'en',
    strategy: 'no_prefix',
    detectBrowserLanguage: {
      useCookie: true,
      cookieKey: 'balise_locale',
      fallbackLocale: 'en'
    }
  }
})
