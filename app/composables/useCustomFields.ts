import type { CreateFieldInput, UpdateFieldInput } from '#shared/schemas/fields'

export type CustomFieldItem = ProjectItem['customFields'][number]

/** Custom fields of a project: read from the project list, defined here by a project admin. */
export function useCustomFields(projectId: () => string | undefined) {
  const { base } = useWorkspaceApi()
  const { projects, refresh } = useProjects()
  const fields = computed(() => projects.value.find(project => project.id === projectId())?.customFields ?? [])
  const url = computed(() => `${base.value}/projects/${projectId()}/fields`)

  async function create(input: CreateFieldInput) {
    await $fetch(url.value, { method: 'POST', body: input })
    await refresh()
  }

  async function update(id: string, input: UpdateFieldInput) {
    await $fetch(`${url.value}/${id}`, { method: 'PATCH', body: input })
    await refresh()
  }

  async function remove(id: string) {
    await $fetch(`${url.value}/${id}`, { method: 'DELETE' })
    await refresh()
  }

  return { fields, create, update, remove }
}
