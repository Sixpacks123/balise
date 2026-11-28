import type { ApiAuth } from './services/tokens'

declare module 'nuxt/schema' {
  interface RequestEventContext {
    auth?: ApiAuth
  }
}

export {}
