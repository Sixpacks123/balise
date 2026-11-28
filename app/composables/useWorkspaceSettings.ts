export function useWorkspaceSettings() {
  const { base } = useWorkspaceApi()
  const { refresh } = useWorkspaces()

  async function rename(name: string) {
    await $fetch(base.value, { method: 'PATCH', body: { name } })
    await refresh()
  }

  async function transfer(userId: string) {
    await $fetch(`${base.value}/transfer`, { method: 'POST', body: { userId } })
    await refresh()
  }

  async function remove() {
    await $fetch(base.value, { method: 'DELETE' })
    await refresh()
  }

  return { rename, transfer, remove }
}
