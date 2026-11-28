import type { InternalApi } from 'nitropack/types'
import type { CreateProjectInput, SetProjectMemberInput, UpdateProjectInput } from '#shared/schemas/projects'

export type ProjectItem = InternalApi['/api/workspaces/:workspaceId/projects']['get'][number]

export function useProjects() {
  const { workspaceId, base } = useWorkspaceApi()
  const { data: projects, refresh } = useFetch(() => `${base.value}/projects`, {
    key: computed(() => `projects-${workspaceId.value}`),
    default: () => [],
    immediate: !!workspaceId.value,
    watch: [workspaceId]
  })

  useActivityEvents((event) => {
    if (event.entityType === 'project') refresh()
  })

  async function create(input: CreateProjectInput) {
    const project = await $fetch(`${base.value}/projects`, { method: 'POST', body: input })
    await refresh()
    return project
  }

  async function update(id: string, input: UpdateProjectInput) {
    await $fetch(`${base.value}/projects/${id}`, { method: 'PATCH', body: input })
    await refresh()
  }

  return { projects, refresh, create, update }
}

export function useProjectMembers(projectId: () => string | undefined) {
  const { workspaceId, base } = useWorkspaceApi()
  const url = computed((): `/api/workspaces/${string}/projects/${string}/members` => `${base.value}/projects/${projectId()}/members`)
  const { data: members, refresh } = useFetch(() => url.value, {
    key: computed(() => `project-members-${workspaceId.value}-${projectId()}`),
    default: () => [],
    immediate: !!projectId(),
    watch: [() => projectId()]
  })

  useActivityEvents((event) => {
    if (event.entityType === 'project' && event.entityId === projectId()) refresh()
  })

  async function set(userId: string, input: SetProjectMemberInput) {
    await $fetch(`${url.value}/${userId}`, { method: 'PUT', body: input })
    await refresh()
  }

  async function remove(userId: string) {
    await $fetch(`${url.value}/${userId}`, { method: 'DELETE' })
    await refresh()
  }

  return { members, set, remove }
}
