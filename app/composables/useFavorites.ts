import type { InternalApi } from 'nitropack/types'
import type { AddFavoriteInput, RecordRecentInput } from '#shared/schemas/favorites'

export type FavoriteItem = InternalApi['/api/workspaces/:workspaceId/favorites']['get'][number]
export type RecentItem = InternalApi['/api/workspaces/:workspaceId/recents']['get'][number]

/** Where a favorite or a recent item leads. */
export function shortcutPath(item: { kind: string, itemId: string, projectKey: string, ref: string | null }) {
  if (item.ref) return taskPath(item.ref)
  if (item.kind === 'saved_filter') return `/projects/${item.projectKey}?filter=${item.itemId}`
  return `/projects/${item.projectKey}`
}

/** Personal favorites and recently opened items of the signed-in user, in the current workspace. */
export function useFavorites() {
  const { workspaceId, base } = useWorkspaceApi()
  const { user } = useUserSession()
  const options = (name: string) => ({
    key: computed(() => `${name}-${workspaceId.value}`),
    default: () => [],
    immediate: !!workspaceId.value,
    watch: [workspaceId]
  })
  const { data: favorites, refresh } = useFetch(() => `${base.value}/favorites`, options('favorites'))
  const { data: recents, refresh: refreshRecents } = useFetch(() => `${base.value}/recents`, options('recents'))

  useActivityEvents((event) => {
    if (event.entityType === 'favorite' && event.entityId === user.value?.id) refresh()
  })

  function find(kind: AddFavoriteInput['kind'], itemId: string | undefined) {
    return favorites.value.find(item => item.kind === kind && item.itemId === itemId)
  }

  async function toggle(input: AddFavoriteInput) {
    const existing = find(input.kind, input.itemId)
    if (existing) {
      await $fetch(`${base.value}/favorites/${existing.id}`, { method: 'DELETE' })
    } else {
      await $fetch(`${base.value}/favorites`, { method: 'POST', body: input })
    }
    await refresh()
  }

  async function reorder(ids: string[]) {
    favorites.value = ids.flatMap(id => favorites.value.filter(item => item.id === id))
    await $fetch(`${base.value}/favorites/order`, { method: 'PUT', body: { ids } })
    await refresh()
  }

  async function record(input: RecordRecentInput) {
    await $fetch(`${base.value}/recents`, { method: 'POST', body: input })
    await refreshRecents()
  }

  return { favorites, recents, find, toggle, reorder, record }
}
