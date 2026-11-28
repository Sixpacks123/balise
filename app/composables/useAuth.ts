import type { LoginInput, RegisterInput, ResetPasswordInput } from '#shared/schemas/auth'

export function useAuth() {
  const { fetch: refreshSession, clear } = useUserSession()

  async function login(input: LoginInput) {
    await $fetch('/api/auth/login', { method: 'POST', body: input })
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
    await $fetch('/api/auth/reset-password', { method: 'POST', body: input })
    await refreshSession()
  }

  return { login, register, logout, requestPasswordReset, resetPassword }
}

export function useRegistrationMode() {
  const { data } = useFetch('/api/auth/registration', { key: 'registration' })
  return { registration: computed(() => data.value?.registration ?? 'open') }
}
