// The favicon goes as is in <link>: prefix it with the base URL (/balise/ on GitHub Pages). Logos go through Nuxt Image, which adds it.
const base = process.env.NUXT_APP_BASE_URL || '/'

export default defineNuxtConfig({
  extends: ['docus'],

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

  site: {
    name: 'Balise'
  },

  compatibilityDate: '2026-06-30'
})
