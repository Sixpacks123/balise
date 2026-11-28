import { refDebounced } from '@vueuse/core'
import type { InternalApi } from 'nitropack/types'

export type SearchResults = InternalApi['/api/workspaces/:workspaceId/search']['get']

/** Workspace-wide search for the command palette: results follow `term`, debounced. */
export function useSearch() {
  const { workspaceId, base } = useWorkspaceApi()
  const term = ref('')
  const q = refDebounced(computed(() => term.value.trim()), 200)

  const { data: results, status, execute, clear } = useFetch(() => `${base.value}/search`, {
    key: computed(() => `search-${workspaceId.value}`),
    query: { q },
    server: false,
    immediate: false,
    watch: false
  })

  watch([q, workspaceId], ([value]) => value ? execute() : clear())

  return { term, results, loading: computed(() => status.value === 'pending') }
}
