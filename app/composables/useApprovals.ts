import type { InternalApi } from 'nitropack/types'
import type { DecideApprovalInput, RequestApprovalInput } from '#shared/schemas/approvals'

export type ApprovalItem = InternalApi['/api/workspaces/:workspaceId/tasks/:taskId/approvals']['get'][number]

/** Approval requests of a task, latest first. */
export function useApprovals(taskId: MaybeRefOrGetter<string | undefined>) {
  const { base } = useWorkspaceApi()
  const url = computed((): `/api/workspaces/${string}/tasks/${string}/approvals` => `${base.value}/tasks/${toValue(taskId)}/approvals`)
  const { data: approvals, refresh } = useFetch(url, {
    default: () => [],
    immediate: !!toValue(taskId),
    watch: false
  })
  watch(() => toValue(taskId), id => id && refresh())

  useActivityEvents((event) => {
    if (toValue(taskId) && event.entityType === 'task') refresh()
  })

  async function request(input: RequestApprovalInput) {
    approvals.value = await $fetch(url.value, { method: 'POST', body: input })
  }

  async function decide(approvalId: string, input: DecideApprovalInput) {
    approvals.value = await $fetch(`${base.value}/approvals/${approvalId}/decision`, { method: 'POST', body: input })
  }

  async function cancel(approvalId: string) {
    approvals.value = await $fetch(`${base.value}/approvals/${approvalId}/cancel`, { method: 'POST' })
  }

  return { approvals, request, decide, cancel }
}
