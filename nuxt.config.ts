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

  $production: {
    routeRules: {
      '/**': {
        headers: {
          'Content-Security-Policy': [
            'default-src \'self\'',
            'script-src \'self\' \'unsafe-inline\'',
            'style-src \'self\' \'unsafe-inline\'',
            'img-src \'self\' data: blob: https:',
            'font-src \'self\' data:',
            'connect-src \'self\'',
            'object-src \'none\'',
            'base-uri \'self\'',
            'frame-ancestors \'self\''
          ].join('; '),
          'Strict-Transport-Security': 'max-age=15552000',
          'X-Content-Type-Options': 'nosniff',
          'X-Frame-Options': 'SAMEORIGIN',
          'Referrer-Policy': 'strict-origin-when-cross-origin',
          'Permissions-Policy': 'camera=(), microphone=(), geolocation=()'
        }
      }
    }
  },

  devtools: {
    enabled: true
  },

  css: ['~/assets/css/main.css'],

  ui: {
    theme: {
      colors: ['primary', 'secondary', 'accent', 'pop', 'success', 'info', 'warning', 'error']
    },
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
    trustProxy: false,
    sessionMaxAgeDays: 30,
    auditRetentionDays: 365,
    loginMaxAttempts: 10,
    passwordMinLength: 8,
    ssoOidcLabel: 'SSO',
    /** Comma-separated hosts webhooks may reach even on a private address, e.g. n8n.internal */
    webhookAllowedHosts: '',
    storage: {
      dir: '.data/files',
      maxFileSizeMb: 25,
      /** Total size of the files of a workspace, 0 for no limit */
      workspaceQuotaMb: 0
    },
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
    '/settings': { redirect: '/settings/general' },
    '/admin': { redirect: '/admin/users' },
    '/todos': { redirect: '/tasks?tab=todos' },
    '/triage': { redirect: '/tasks?tab=requests' }
  },

  compatibilityDate: '2026-06-30',

  nitro: {
    experimental: {
      websocket: true,
      tasks: true
    },
    scheduledTasks: {
      '*/15 * * * *': ['gitlab:sync'],
      '0 3 * * *': ['maintenance:purge'],
      '* * * * *': ['reminders:send', 'gitlab:push', 'webhooks:deliver']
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
