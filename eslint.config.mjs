// @ts-check
import withNuxt from './.nuxt/eslint.config.mjs'

export default withNuxt(
  {
    rules: {
      'vue/no-multiple-template-root': 'off',
      'vue/max-attributes-per-line': ['error', { singleline: 3 }]
    }
  },
  {
    // Vue Bits components carry their own BEM classes in a <style> block
    files: ['app/components/bits/**'],
    rules: {
      'better-tailwindcss/no-unknown-classes': 'off'
    }
  }
)
