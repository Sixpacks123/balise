import type { CreateStatusInput, UpdateStatusInput } from '#shared/schemas/tasks'

export type ProjectStatusItem = ProjectItem['statuses'][number]

/** Statuses of a project: read from the project list, changed here by a project admin. */
export function useProjectStatuses(projectId: () => string | undefined) {
  const { base } = useWorkspaceApi()
  const { projects, refresh } = useProjects()
  const statuses = computed(() => projects.value.find(project => project.id === projectId())?.statuses ?? [])
  const url = computed(() => `${base.value}/projects/${projectId()}/statuses`)

  async function create(input: CreateStatusInput) {
    await $fetch(url.value, { method: 'POST', body: input })
    await refresh()
  }

  async function update(id: string, input: UpdateStatusInput) {
    await $fetch(`${url.value}/${id}`, { method: 'PATCH', body: input })
    await refresh()
  }

  async function remove(id: string, replacementId?: string) {
    await $fetch(`${url.value}/${id}`, { method: 'DELETE', query: { replacementId } })
    await refresh()
  }

  return { statuses, create, update, remove }
}
