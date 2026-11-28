// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  modules: [
    '@nuxt/eslint',
    '@nuxt/ui',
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
    '/settings': { redirect: '/settings/members' }
  },

  compatibilityDate: '2026-06-30',

  nitro: {
    experimental: {
      websocket: true,
      tasks: true
    },
    scheduledTasks: {
      '*/15 * * * *': ['gitlab:sync']
    }
  },

  eslint: {
    config: {
      stylistic: {
        commaDangle: 'never',
        braceStyle: '1tbs'
      }
    }
  }
})
