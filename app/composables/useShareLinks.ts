import type { InternalApi } from 'nitropack/types'
import type { CreateShareLinkInput } from '#shared/schemas/sharing'

export type ShareLinkItem = InternalApi['/api/workspaces/:workspaceId/share-links']['get'][number]

/** The public links of the workspace, for admins. The URL holds the secret: it only comes back on creation and renewal. */
export function useShareLinks() {
  const { workspaceId, base } = useWorkspaceApi()
  const { data: links, refresh } = useWorkspaceFetch(() => `${base.value}/share-links`, {
    key: computed(() => `share-links-${workspaceId.value}`)
  })

  useActivityEvents((event) => {
    if (event.entityType === 'share_link') refresh()
  })

  async function create(input: Partial<CreateShareLinkInput> & { projectId: string }) {
    const link = await $fetch(`${base.value}/share-links`, { method: 'POST', body: input })
    await refresh()
    return link
  }

  async function renew(id: string) {
    const link = await $fetch(`${base.value}/share-links/${id}/token`, { method: 'POST' })
    await refresh()
    return link
  }

  async function revoke(id: string) {
    await $fetch(`${base.value}/share-links/${id}`, { method: 'DELETE' })
    await refresh()
  }

  return { links, create, renew, revoke }
}

/** The public page of a link, for people without an account. The password stays in memory and goes in a header. */
export function usePublicShare(token: MaybeRefOrGetter<string>) {
  const password = ref('')
  const { data: share, error, refresh, status } = useFetch(() => `/api/share/${toValue(token)}`, {
    headers: computed((): Record<string, string> => (password.value ? { 'x-share-password': password.value } : {})),
    watch: false
  })

  async function unlock(value: string) {
    password.value = value
    await refresh()
  }

  /** A password was sent and refused. */
  const wrongPassword = computed(() => !!password.value && error.value?.statusCode === 401)

  return { share, error, status, wrongPassword, unlock }
}
