import type { InternalApi } from 'nitropack/types'

export type TrashItem = InternalApi['/api/workspaces/:workspaceId/trash']['get'][number]

/** Tasks in the trash of the current workspace. */
export function useTrash() {
  const { workspaceId, base } = useWorkspaceApi()
  const { data: items, refresh } = useWorkspaceFetch(() => `${base.value}/trash`, {
    key: computed(() => `trash-${workspaceId.value}`)
  })

  useActivityEvents((event) => {
    if (event.entityType === 'task') refresh()
  })

  async function restore(taskIds: string[]) {
    await $fetch(`${base.value}/trash/restore`, { method: 'POST', body: { taskIds } })
    await refresh()
  }

  async function purge(taskId: string) {
    await $fetch(`${base.value}/trash/${taskId}`, { method: 'DELETE' })
    await refresh()
  }

  return { items, refresh, restore, purge }
}
