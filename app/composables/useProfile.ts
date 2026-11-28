import type { ChangePasswordInput, UpdateProfileInput } from '#shared/schemas/auth'

export function useProfile() {
  const { loggedIn, fetch: refreshSession } = useUserSession()
  const { data: profile, refresh } = useFetch('/api/me', { key: 'me', immediate: loggedIn.value, watch: [loggedIn] })

  async function update(input: UpdateProfileInput) {
    profile.value = await $fetch('/api/me', { method: 'PATCH', body: input })
    await refreshSession()
  }

  async function changePassword(input: ChangePasswordInput) {
    await $fetch('/api/me/password', { method: 'PUT', body: input })
  }

  return { profile, refresh, update, changePassword }
}
