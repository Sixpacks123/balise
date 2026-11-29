import type { InternalApi } from 'nitropack/types'
import type { CreateAbsenceInput } from '#shared/schemas/workload'

export type WorkloadRow = InternalApi['/api/workspaces/:workspaceId/workload']['get'][number]
export type AbsenceItem = InternalApi['/api/workspaces/:workspaceId/absences']['get'][number]

/** Open tasks assigned to each member of the current workspace, with their absences. */
export function useWorkload() {
  const { workspaceId, base } = useWorkspaceApi()
  const { data: workload, refresh, status } = useWorkspaceFetch(() => `${base.value}/workload`, {
    key: computed(() => `workload-${workspaceId.value}`)
  })

  useActivityEvents((event) => {
    if (['task', 'absence', 'member'].includes(event.entityType)) refresh()
  })

  async function reassign(taskId: string, assigneeId: string | null) {
    await $fetch<unknown>(`${base.value}/tasks/${taskId}`, { method: 'PATCH', body: { assigneeId } })
    await refresh()
  }

  return { workload, refresh, status, reassign }
}

/** Current and upcoming absences of the members of the current workspace. */
export function useAbsences() {
  const { workspaceId, base } = useWorkspaceApi()
  const { data: absences, refresh } = useWorkspaceFetch(() => `${base.value}/absences`, {
    key: computed(() => `absences-${workspaceId.value}`)
  })

  useActivityEvents((event) => {
    if (event.entityType === 'absence' || event.entityType === 'member') refresh()
  })

  async function create(input: CreateAbsenceInput) {
    await $fetch(`${base.value}/absences`, { method: 'POST', body: input })
    await refresh()
  }

  async function remove(id: string) {
    await $fetch(`${base.value}/absences/${id}`, { method: 'DELETE' })
    await refresh()
  }

  return { absences, refresh, create, remove }
}
