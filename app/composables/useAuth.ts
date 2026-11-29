import type { LoginInput, RegisterInput, ResetPasswordInput } from '#shared/schemas/auth'

export function useAuth() {
  const { fetch: refreshSession, clear } = useUserSession()

  async function login(input: LoginInput) {
    const { twoFactor } = await $fetch('/api/auth/login', { method: 'POST', body: input })
    if (!twoFactor) {
      await refreshSession()
    }
    return { twoFactor }
  }

  async function verifySecondFactor(code: string) {
    await $fetch('/api/auth/two-factor', { method: 'POST', body: { code } })
    await refreshSession()
  }

  async function register(input: RegisterInput) {
    await $fetch('/api/auth/register', { method: 'POST', body: input })
    await refreshSession()
  }

  async function logout() {
    await clear()
    await navigateTo('/login')
  }

  async function requestPasswordReset(email: string) {
    await $fetch('/api/auth/forgot-password', { method: 'POST', body: { email } })
  }

  async function resetPassword(input: ResetPasswordInput) {
    const { signIn } = await $fetch('/api/auth/reset-password', { method: 'POST', body: input })
    if (!signIn) {
      await refreshSession()
    }
    return { signIn }
  }

  function verifyEmail(token: string) {
    return $fetch('/api/auth/verify-email', { method: 'POST', body: { token } })
  }

  return { login, verifySecondFactor, register, logout, requestPasswordReset, resetPassword, verifyEmail }
}

export function useAuthMethods() {
  const { data } = useFetch('/api/auth/methods', { key: 'auth-methods' })
  return {
    registration: computed(() => data.value?.registration ?? 'open'),
    passwordLogin: computed(() => data.value?.passwordLogin ?? 'all'),
    providers: computed(() => data.value?.providers ?? [])
  }
}
