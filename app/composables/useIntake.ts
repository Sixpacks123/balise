import type { InternalApi } from 'nitropack/types'
import type { AcceptIntakeRequestInput, CreateIntakeRequestInput, IntakeStatus } from '#shared/schemas/intake'

export type IntakeRequestItem = InternalApi['/api/workspaces/:workspaceId/intake']['get'][number]

/** Requests of the triage inbox with the given status. */
export function useIntake(status: MaybeRefOrGetter<IntakeStatus> = 'pending') {
  const { workspaceId, base } = useWorkspaceApi()
  const { data: requests, refresh } = useFetch(() => `${base.value}/intake`, {
    key: computed(() => `intake-${workspaceId.value}-${toValue(status)}`),
    query: computed(() => ({ status: toValue(status) })),
    default: () => [],
    immediate: !!workspaceId.value,
    watch: [workspaceId, () => toValue(status)]
  })

  useActivityEvents((event) => {
    if (event.entityType === 'intake') refresh()
  })

  const requestUrl = (id: string): `/api/workspaces/${string}/intake/${string}` => `${base.value}/intake/${id}`

  async function create(input: CreateIntakeRequestInput) {
    await $fetch(`${base.value}/intake`, { method: 'POST', body: input })
    await refresh()
  }

  async function accept(id: string, input: AcceptIntakeRequestInput) {
    const request = await $fetch(`${requestUrl(id)}/accept`, { method: 'POST', body: input })
    await refresh()
    return request
  }

  async function decline(id: string) {
    await $fetch(`${requestUrl(id)}/decline`, { method: 'POST' })
    await refresh()
  }

  return { requests, refresh, create, accept, decline }
}
