import type { Role } from './services/access'

declare module 'nuxt/schema' {
  interface RequestEventContext {
    auth?: { userId: string, workspaceId: string, role: Role }
  }
}

export {}
