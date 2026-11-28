export function useWorkspaces() {
  const { data: workspaces, refresh } = useFetch('/api/workspaces', { key: 'workspaces', default: () => [] })
  const currentId = useCookie<string | null>('balise-workspace', { default: () => null })
  const current = computed(() => workspaces.value.find(w => w.id === currentId.value) ?? workspaces.value[0] ?? null)

  function select(id: string) {
    currentId.value = id
  }

  return { workspaces, current, select, refresh }
}
