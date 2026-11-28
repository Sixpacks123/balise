import type { ChangePasswordInput, UpdateProfileInput } from '#shared/schemas/auth'

export function useProfile() {
  const { loggedIn, fetch: refreshSession } = useUserSession()
  const { data: profile, refresh } = useFetch('/api/me', { key: 'me', immediate: loggedIn.value, watch: [loggedIn] })

  async function update(input: UpdateProfileInput) {
    profile.value = await $fetch('/api/me', { method: 'PATCH', body: input })
    await refreshSession()
  }

  return { profile, refresh, update }
}

export function useSecurity() {
  const { data: sessions, refresh } = useFetch('/api/me/sessions', { key: 'my-sessions', default: () => [] })

  async function changePassword(input: ChangePasswordInput) {
    await $fetch('/api/me/password', { method: 'PUT', body: input })
    await refresh()
  }

  async function revokeSession(id: string) {
    await $fetch(`/api/me/sessions/${id}`, { method: 'DELETE' })
    await refresh()
  }

  async function revokeOtherSessions() {
    await $fetch('/api/me/sessions', { method: 'DELETE' })
    await refresh()
  }

  return { sessions, changePassword, revokeSession, revokeOtherSessions }
}
