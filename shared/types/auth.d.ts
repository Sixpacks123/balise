declare module '#auth-utils' {
  interface User {
    id: string
    email: string
    name: string
  }

  interface SecureSessionData {
    sessionId?: string
    pendingTwoFactor?: { userId: string, expiresAt: number }
  }
}

export {}
