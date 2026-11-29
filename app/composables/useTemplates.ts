import type { InternalApi } from 'nitropack/types'
import type { CreateProjectTemplateInput, CreateTaskTemplateInput, TemplateLocale, UpdateProjectTemplateInput, UpdateTaskTemplateInput } from '#shared/schemas/templates'

export type TaskTemplateItem = InternalApi['/api/workspaces/:workspaceId/task-templates']['get'][number]
export type ProjectTemplateItem = InternalApi['/api/workspaces/:workspaceId/project-templates']['get'][number]

/** Task templates of the workspace: read by every member, managed by admins. */
export function useTaskTemplates() {
  const { workspaceId, base } = useWorkspaceApi()
  const { data: templates, refresh } = useWorkspaceFetch(() => `${base.value}/task-templates`, {
    key: computed(() => `task-templates-${workspaceId.value}`)
  })

  useActivityEvents((event) => {
    if (event.entityType === 'task_template') refresh()
  })

  async function create(input: CreateTaskTemplateInput) {
    await $fetch(`${base.value}/task-templates`, { method: 'POST', body: input })
    await refresh()
  }

  async function update(id: string, input: UpdateTaskTemplateInput) {
    await $fetch(`${base.value}/task-templates/${id}`, { method: 'PATCH', body: input })
    await refresh()
  }

  async function remove(id: string) {
    await $fetch(`${base.value}/task-templates/${id}`, { method: 'DELETE' })
    await refresh()
  }

  async function addDefaults(locale: TemplateLocale) {
    await $fetch(`${base.value}/task-templates/defaults`, { method: 'POST', body: { locale } })
    await refresh()
  }

  return { templates, create, update, remove, addDefaults }
}

/** Project templates of the workspace, made from a project and read by admins only. */
export function useProjectTemplates() {
  const { workspaceId, base } = useWorkspaceApi()
  const { canManage } = usePermissions()
  const { data: templates, refresh } = useWorkspaceFetch(() => `${base.value}/project-templates`, {
    key: computed(() => `project-templates-${workspaceId.value}`),
    immediate: !!workspaceId.value && canManage.value,
    watch: [canManage]
  })

  useActivityEvents((event) => {
    if (canManage.value && event.entityType === 'project_template') refresh()
  })

  async function create(input: CreateProjectTemplateInput) {
    await $fetch(`${base.value}/project-templates`, { method: 'POST', body: input })
    await refresh()
  }

  async function update(id: string, input: UpdateProjectTemplateInput) {
    await $fetch(`${base.value}/project-templates/${id}`, { method: 'PATCH', body: input })
    await refresh()
  }

  async function remove(id: string) {
    await $fetch(`${base.value}/project-templates/${id}`, { method: 'DELETE' })
    await refresh()
  }

  return { templates, create, update, remove }
}
