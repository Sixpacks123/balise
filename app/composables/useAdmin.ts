import type { RegistrationMode } from '#shared/schemas/admin'

export function useInstanceAdmin() {
  const { data: users, refresh } = useFetch('/api/admin/users', { key: 'admin-users', default: () => [] })
  const { data: settings } = useFetch('/api/admin/settings', { key: 'admin-settings' })

  async function updateUser(id: string, changes: { disabled?: boolean, isAdmin?: boolean }) {
    await $fetch(`/api/admin/users/${id}`, { method: 'PATCH', body: changes })
    await refresh()
  }

  async function setRegistration(registration: RegistrationMode) {
    settings.value = await $fetch('/api/admin/settings', { method: 'PUT', body: { registration } })
  }

  return { users, settings, updateUser, setRegistration }
}
