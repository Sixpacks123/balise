import type { InternalApi } from 'nitropack/types'
import type { UpdateTaskInput } from '#shared/schemas/tasks'
import type { CreateAbsenceInput } from '#shared/schemas/workload'

export type WorkloadRow = InternalApi['/api/workspaces/:workspaceId/workload']['get'][number]

/** Open tasks assigned to each member of the current workspace, with their absences. Guests have none. */
export function useWorkload() {
  const { workspaceId, base } = useWorkspaceApi()
  const { canSeeActivity } = usePermissions()
  const { data: workload, refresh, status } = useWorkspaceFetch(() => `${base.value}/workload`, {
    key: computed(() => `workload-${workspaceId.value}`),
    query: { today: useLocalDay() },
    server: false,
    immediate: !!workspaceId.value && canSeeActivity.value
  })

  useActivityEvents((event) => {
    if (canSeeActivity.value && ['task', 'absence', 'member'].includes(event.entityType)) refresh()
  })

  async function reassign(taskId: string, assigneeId: string | null) {
    const changes: UpdateTaskInput = { assigneeId }
    await $fetch<unknown>(`${base.value}/tasks/${taskId}`, { method: 'PATCH', body: changes })
    await refresh()
  }

  async function addAbsence(input: CreateAbsenceInput) {
    await $fetch(`${base.value}/absences`, { method: 'POST', body: input })
    await refresh()
  }

  async function removeAbsence(id: string) {
    await $fetch(`${base.value}/absences/${id}`, { method: 'DELETE' })
    await refresh()
  }

  return { workload, refresh, status, reassign, addAbsence, removeAbsence }
}

/** Current and upcoming absences of the members of the current workspace, to warn when assigning. */
export function useAbsences() {
  const { workspaceId, base } = useWorkspaceApi()
  const { canSeeActivity } = usePermissions()
  const { data: absences, refresh } = useWorkspaceFetch(() => `${base.value}/absences`, {
    key: computed(() => `absences-${workspaceId.value}`),
    query: { today: useLocalDay() },
    server: false,
    immediate: !!workspaceId.value && canSeeActivity.value
  })

  useActivityEvents((event) => {
    if (canSeeActivity.value && (event.entityType === 'absence' || event.entityType === 'member')) refresh()
  })

  return { absences }
}
