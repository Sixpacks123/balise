import type { CreateWorkspaceInput } from '#shared/schemas/workspaces'

/** Id of the workspace chosen by the user; the first one when it is not theirs. */
export function useCurrentWorkspaceId() {
  return useCookie<string | null>('balise-workspace', { default: () => null })
}

export function useWorkspaces() {
  const request = useFetch('/api/workspaces', { key: 'workspaces', default: () => [] })
  const { data: workspaces, refresh } = request
  const currentId = useCurrentWorkspaceId()
  const current = computed(() => workspaces.value.find(w => w.id === currentId.value) ?? workspaces.value[0] ?? null)

  function select(id: string) {
    currentId.value = id
  }

  async function create(input: CreateWorkspaceInput) {
    const workspace = await $fetch('/api/workspaces', { method: 'POST', body: input })
    await refresh()
    select(workspace.id)
    return workspace
  }

  return { workspaces, current, select, create, refresh, ready: request }
}

export function useWorkspaceApi() {
  const { current } = useWorkspaces()
  const workspaceId = computed(() => current.value?.id)
  const base = computed((): `/api/workspaces/${string}` => `/api/workspaces/${workspaceId.value}`)
  return { workspaceId, base }
}
