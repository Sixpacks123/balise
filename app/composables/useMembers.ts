import type { InternalApi } from 'nitropack/types'
import type { AddMemberInput, Role } from '#shared/schemas/workspaces'

export type MemberItem = InternalApi['/api/workspaces/:workspaceId/members']['get'][number]

export function useMembers() {
  const { workspaceId, base } = useWorkspaceApi()
  const { refresh: refreshWorkspaces } = useWorkspaces()
  const { data: members, refresh } = useFetch(() => `${base.value}/members`, {
    key: computed(() => `members-${workspaceId.value}`),
    default: () => [],
    immediate: !!workspaceId.value,
    watch: [workspaceId]
  })

  useActivityEvents((event) => {
    if (event.entityType === 'member') {
      refresh()
      refreshWorkspaces()
    }
  })

  async function add(input: AddMemberInput) {
    await $fetch(`${base.value}/members`, { method: 'POST', body: input })
    await refresh()
  }

  async function changeRole(userId: string, role: Role) {
    await $fetch(`${base.value}/members/${userId}`, { method: 'PATCH', body: { role } })
    await refresh()
  }

  async function setProjects(userId: string, projectIds: string[]) {
    await $fetch(`${base.value}/members/${userId}/projects`, { method: 'PUT', body: { projectIds } })
    await refresh()
  }

  async function remove(userId: string) {
    await $fetch(`${base.value}/members/${userId}`, { method: 'DELETE' })
    await refresh()
  }

  return { members, refresh, add, changeRole, setProjects, remove }
}
