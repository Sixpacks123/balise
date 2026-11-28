import type { CreateTokenInput } from '#shared/schemas/workspaces'

export function useTokens(all: Ref<boolean> = ref(false)) {
  const { workspaceId, base } = useWorkspaceApi()
  const { data: tokens, refresh } = useFetch(() => `${base.value}/tokens`, {
    query: computed(() => (all.value ? { all: 'true' } : {})),
    default: () => [],
    immediate: !!workspaceId.value,
    watch: [workspaceId]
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
