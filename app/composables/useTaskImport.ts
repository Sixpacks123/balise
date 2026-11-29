import type { InternalApi } from 'nitropack/types'
import type { TaskImportInput } from '#shared/schemas/imports'

export type ImportPreview = InternalApi['/api/workspaces/:workspaceId/projects/:projectId/import-preview']['post']

/** Import of tasks from a file into a project, for its admins. The new tasks reach the lists by the real-time events. */
export function useTaskImport(projectId: MaybeRefOrGetter<string>) {
  const { base } = useWorkspaceApi()
  const url = computed(() => `${base.value}/projects/${toValue(projectId)}`)

  function preview(input: TaskImportInput) {
    return $fetch<ImportPreview>(`${url.value}/import-preview`, { method: 'POST', body: input })
  }

  function run(input: TaskImportInput) {
    return $fetch(`${url.value}/import`, { method: 'POST', body: input })
  }

  return { preview, run }
}
