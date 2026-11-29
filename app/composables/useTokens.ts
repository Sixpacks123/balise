import type { CreateTokenInput } from '#shared/schemas/workspaces'

export function useTokens(all: Ref<boolean> = ref(false)) {
  const { base } = useWorkspaceApi()
  const { data: tokens, refresh } = useWorkspaceFetch(() => `${base.value}/tokens`, {
    query: computed(() => (all.value ? { all: 'true' } : {}))
  })

  async function create(input: CreateTokenInput) {
    const token = await $fetch(`${base.value}/tokens`, { method: 'POST', body: input })
    await refresh()
    return token
  }

  async function revoke(id: string) {
    await $fetch(`${base.value}/tokens/${id}`, { method: 'DELETE' })
    await refresh()
  }

  return { tokens, create, revoke }
}
