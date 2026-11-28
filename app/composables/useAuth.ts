import type { LoginInput, RegisterInput } from '#shared/schemas/auth'

export function useAuth() {
  const { fetch: refreshSession } = useUserSession()

  async function login(input: LoginInput) {
    await $fetch('/api/auth/login', { method: 'POST', body: input })
    await refreshSession()
  }

  async function register(input: RegisterInput) {
    await $fetch('/api/auth/register', { method: 'POST', body: input })
    await refreshSession()
  }

  return { login, register }
}
