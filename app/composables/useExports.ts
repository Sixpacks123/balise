import type { TaskFilter } from '#shared/schemas/planning'

export function useExports() {
  const { current } = useWorkspaces()
  const base = computed(() => `/api/workspaces/${current.value?.id}`)

  function roadmapUrl(projectId: string, format: 'md' | 'docx') {
    return `${base.value}/projects/${projectId}/roadmap?${new URLSearchParams({ format })}`
  }

  function tasksUrl(projectId: string, filter: TaskFilter) {
    const query = new URLSearchParams({ projectId })
    for (const [key, value] of Object.entries(filter)) {
      const text = Array.isArray(value) ? value.join(',') : value
      if (text) query.set(key, String(text))
    }
    return `${base.value}/tasks/export?${query}`
  }

  return { roadmapUrl, tasksUrl }
}
