import type { InternalApi } from 'nitropack/types'
import type { AssignOwnerInput, AuditAction, CreateUserInput, InstanceSettingsInput } from '#shared/schemas/admin'

export type AdminUserQuery = { q?: string, status?: 'active' | 'disabled' | 'admin', offset: number, limit: number }
export type AdminUserDetail = InternalApi['/api/admin/users/:userId']['get']
export type AdminWorkspace = InternalApi['/api/admin/workspaces']['get'][number]

export function useAdminUsers(query: Ref<AdminUserQuery>) {
  const { data, refresh, status } = useFetch('/api/admin/users', {
    key: 'admin-users',
    query,
    default: () => ({ items: [], total: 0 })
  })

  async function create(input: CreateUserInput) {
    const result = await $fetch('/api/admin/users', { method: 'POST', body: input })
    await refresh()
    return result
  }

  return { users: computed(() => data.value.items), total: computed(() => data.value.total), status, create }
}

export function useAdminUser(userId: string) {
  const { data: user, refresh, error } = useFetch(`/api/admin/users/${userId}`, { key: `admin-user-${userId}` })

  async function update(changes: { disabled?: boolean, isAdmin?: boolean }) {
    await $fetch(`/api/admin/users/${userId}`, { method: 'PATCH', body: changes })
    await refresh()
  }

  async function createResetLink() {
    const { url } = await $fetch(`/api/admin/users/${userId}/reset-link`, { method: 'POST' })
    return url
  }

  async function revokeSessions() {
    await $fetch(`/api/admin/users/${userId}/sessions`, { method: 'DELETE' })
    await refresh()
  }

  async function revokeToken(tokenId: string) {
    await $fetch(`/api/admin/tokens/${tokenId}`, { method: 'DELETE' })
    await refresh()
  }

  async function resetTwoFactor() {
    await $fetch(`/api/admin/users/${userId}/two-factor`, { method: 'DELETE' })
    await refresh()
  }

  async function removeIdentity(identityId: string) {
    await $fetch(`/api/admin/users/${userId}/identities/${identityId}`, { method: 'DELETE' })
    await refresh()
  }

  async function unlock() {
    await $fetch(`/api/admin/users/${userId}/unlock`, { method: 'POST' })
    await refresh()
  }

  async function remove() {
    await $fetch(`/api/admin/users/${userId}`, { method: 'DELETE' })
  }

  return { user, error, update, createResetLink, revokeSessions, revokeToken, resetTwoFactor, removeIdentity, unlock, remove }
}

export function useAdminSettings() {
  const { data: settings } = useFetch('/api/admin/settings', { key: 'admin-settings' })

  async function update(input: InstanceSettingsInput) {
    const updated = await $fetch('/api/admin/settings', { method: 'PUT', body: input })
    if (settings.value) {
      settings.value = { ...settings.value, ...updated }
    }
    if (input.announcement !== undefined || input.name || input.defaultInviteRole) {
      await refreshNuxtData('instance')
    }
  }

  return { settings, update }
}

export function useAdminStatus() {
  const { data: status, refresh } = useFetch('/api/admin/status', { key: 'admin-status' })

  function sendTestEmail() {
    return $fetch('/api/admin/test-email', { method: 'POST' })
  }

  return { status, refresh, sendTestEmail }
}

export function useAuditLog(filters: Ref<{ action?: AuditAction, actorId?: string }>) {
  const { data: entries, refresh } = useFetch('/api/admin/audit', {
    key: 'admin-audit',
    query: computed(() => ({ ...filters.value, limit: 50 })),
    default: () => []
  })
  const hasMore = ref(true)
  watch(entries, (value) => {
    hasMore.value = value.length % 50 === 0 && value.length > 0
  }, { immediate: true })

  async function loadMore() {
    const last = entries.value.at(-1)
    const next = await $fetch('/api/admin/audit', { query: { ...filters.value, limit: 50, before: last?.createdAt } })
    entries.value = [...entries.value, ...next]
    hasMore.value = next.length === 50
  }

  return { entries, refresh, hasMore, loadMore }
}

export function useAdminWorkspaces() {
  const { data: workspaces, refresh } = useFetch('/api/admin/workspaces', { key: 'admin-workspaces', default: () => [] })
  const { refresh: refreshMine, select } = useWorkspaces()

  async function assignOwner(workspaceId: string, input: AssignOwnerInput) {
    await $fetch(`/api/admin/workspaces/${workspaceId}/owner`, { method: 'PUT', body: input })
    await refresh()
  }

  async function join(workspaceId: string) {
    await $fetch(`/api/admin/workspaces/${workspaceId}/join`, { method: 'POST' })
    await Promise.all([refresh(), refreshMine()])
    select(workspaceId)
  }

  async function remove(workspaceId: string) {
    await $fetch(`/api/admin/workspaces/${workspaceId}`, { method: 'DELETE' })
    await Promise.all([refresh(), refreshMine()])
  }

  return { workspaces, assignOwner, join, remove }
}
