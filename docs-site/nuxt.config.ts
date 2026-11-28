// The favicon goes as is in <link>: prefix it with the base URL (/balise/ on GitHub Pages). Logos go through Nuxt Image, which adds it.
const base = process.env.NUXT_APP_BASE_URL || '/'

export default defineNuxtConfig({
  extends: ['docus'],

  site: {
    name: 'Balise'
  },

  appConfig: {
    header: {
      logo: {
        light: '/brand/balise-logo-horizontal.svg',
        dark: '/brand/balise-logo-horizontal-dark.svg',
        alt: 'Balise',
        favicon: `${base}favicon.svg`
      }
    }
  },

  compatibilityDate: '2026-06-30'
})
