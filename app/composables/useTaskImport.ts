import type { InternalApi } from 'nitropack/types'
import type { TaskImportInput } from '#shared/schemas/imports'

export type ImportPreview = InternalApi['/api/workspaces/:workspaceId/projects/:projectId/import-preview']['post']

/** Import of tasks from a file into a project, for its admins. The new tasks reach the lists by the real-time events. */
export function useTaskImport(projectId: MaybeRefOrGetter<string>) {
  const { base } = useWorkspaceApi()
  let latest = 0

  /** Null when a newer preview was asked in the meantime. */
  async function preview(input: TaskImportInput): Promise<ImportPreview | null> {
    const call = ++latest
    const result = await $fetch(`${base.value}/projects/${toValue(projectId)}/import-preview`, { method: 'POST', body: input })
    return call === latest ? result : null
  }

  function run(input: TaskImportInput) {
    return $fetch(`${base.value}/projects/${toValue(projectId)}/import`, { method: 'POST', body: input })
  }

  return { preview, run }
}
