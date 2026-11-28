import type { InternalApi } from 'nitropack/types'
import type { AddMemberInput } from '#shared/schemas/workspaces'

export type InvitationItem = InternalApi['/api/workspaces/:workspaceId/invitations']['get'][number]

export function useInvitations() {
  const { workspaceId, base } = useWorkspaceApi()
  const { canManage } = usePermissions()
  const { refresh: refreshMembers } = useMembers()

  const { data: invitations, refresh } = useFetch(() => `${base.value}/invitations`, {
    key: computed(() => `invitations-${workspaceId.value}`),
    default: () => [],
    immediate: !!workspaceId.value && canManage.value,
    watch: [workspaceId, canManage]
  })

  useActivityEvents((event) => {
    if (canManage.value && (event.entityType === 'invitation' || event.entityType === 'member')) {
      refresh()
    }
  })

  async function invite(input: AddMemberInput) {
    const result = await $fetch(`${base.value}/invitations`, { method: 'POST', body: input })
    await (result.invited ? refresh() : refreshMembers())
    return result
  }

  async function cancel(id: string) {
    await $fetch(`${base.value}/invitations/${id}`, { method: 'DELETE' })
    await refresh()
  }

  return { invitations, invite, cancel }
}

export function useInvitation(token: string) {
  const { data: invitation, error } = useFetch(`/api/invitations/${token}`, { key: `invitation-${token}` })
  const { select, refresh: refreshWorkspaces } = useWorkspaces()

  async function accept() {
    const { workspaceId } = await $fetch(`/api/invitations/${token}/accept`, { method: 'POST' })
    await refreshWorkspaces()
    select(workspaceId)
  }

  return { invitation, error, accept }
}
