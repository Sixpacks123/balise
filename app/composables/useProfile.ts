import type { ChangePasswordInput, DeleteAccountInput, GitlabAccountInput, UpdateProfileInput } from '#shared/schemas/auth'

export function useProfile() {
  const { loggedIn, fetch: refreshSession, clear } = useUserSession()
  const { data: profile, refresh } = useFetch('/api/me', { key: 'me', immediate: loggedIn.value, watch: [loggedIn] })

  async function update(input: UpdateProfileInput) {
    await $fetch('/api/me', { method: 'PATCH', body: input })
    await Promise.all([refresh(), refreshSession()])
  }

  /** Resolves to whether an email left: nothing is sent without SMTP, or when too many were asked. */
  async function sendEmailVerification() {
    const { sent } = await $fetch('/api/me/email-verification', { method: 'POST' })
    return sent
  }

  async function linkGitlab(input: GitlabAccountInput) {
    await $fetch('/api/me/gitlab', { method: 'PUT', body: input })
    await refresh()
  }

  async function unlinkGitlab() {
    await $fetch('/api/me/gitlab', { method: 'DELETE' })
    await refresh()
  }

  const exportUrl = '/api/me/export'

  async function deleteAccount(input: DeleteAccountInput) {
    await $fetch('/api/me', { method: 'DELETE', body: input })
    await clear()
    await navigateTo('/login')
  }

  return { profile, refresh, update, sendEmailVerification, linkGitlab, unlinkGitlab, exportUrl, deleteAccount }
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

export function useTwoFactor() {
  const { refresh: refreshProfile } = useProfile()
  const { data: status, refresh } = useFetch('/api/me/two-factor', { key: 'my-two-factor' })

  function startSetup() {
    return $fetch('/api/me/two-factor/setup', { method: 'POST' })
  }

  async function confirmSetup(code: string) {
    const result = await $fetch('/api/me/two-factor/confirm', { method: 'POST', body: { code } })
    await Promise.all([refresh(), refreshProfile()])
    return result.recoveryCodes
  }

  async function regenerateRecoveryCodes(code: string) {
    const result = await $fetch('/api/me/two-factor/recovery-codes', { method: 'POST', body: { code } })
    await refresh()
    return result.recoveryCodes
  }

  async function disable(code: string) {
    await $fetch('/api/me/two-factor', { method: 'DELETE', body: { code } })
    await Promise.all([refresh(), refreshProfile()])
  }

  return { status, startSetup, confirmSetup, regenerateRecoveryCodes, disable }
}
