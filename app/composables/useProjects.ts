import type { InternalApi } from 'nitropack/types'
import type { CreateProjectInput, UpdateProjectInput } from '#shared/schemas/projects'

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
