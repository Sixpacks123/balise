import type { InternalApi } from 'nitropack/types'
import type { CreateSavedFilterInput, UpdateSavedFilterInput } from '#shared/schemas/planning'

export type SavedFilterItem = InternalApi['/api/workspaces/:workspaceId/saved-filters']['get'][number]

/** Direct link to a view: of a project by its key, or of every project with a null key. */
export function viewPath(id: string, projectKey: string | null) {
  return projectKey ? `/projects/${projectKey}?view=${id}` : `/tasks?view=${id}`
}

/** Saved views of the workspace the signed-in user can open: their own and the shared ones. */
export function useSavedFilters() {
  const { workspaceId, base } = useWorkspaceApi()
  const { data: savedFilters, refresh } = useWorkspaceFetch(() => `${base.value}/saved-filters`, {
    key: computed(() => `saved-filters-${workspaceId.value}`)
  })

  useActivityEvents((event) => {
    if (event.entityType === 'saved_filter') refresh()
  })

  /** Views of a project, or of every project with null. */
  function of(projectId: string | null | undefined) {
    return savedFilters.value.filter(view => view.projectId === (projectId ?? null))
  }

  async function create(input: CreateSavedFilterInput) {
    const view = await $fetch(`${base.value}/saved-filters`, { method: 'POST', body: input })
    await refresh()
    return view
  }

  async function update(id: string, input: UpdateSavedFilterInput) {
    await $fetch(`${base.value}/saved-filters/${id}`, { method: 'PATCH', body: input })
    await refresh()
  }

  async function remove(id: string) {
    await $fetch(`${base.value}/saved-filters/${id}`, { method: 'DELETE' })
    await refresh()
  }

  return { savedFilters, of, create, update, remove }
}
