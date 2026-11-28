import type { TaskFilter } from '#shared/schemas/planning'

export function useExports() {
  const { base } = useWorkspaceApi()

  function roadmapUrl(projectId: string, format: 'md' | 'docx') {
    return `${base.value}/exports/roadmap?${new URLSearchParams({ projectId, format })}`
  }

  function tasksUrl(projectId: string, filter: TaskFilter) {
    const query = new URLSearchParams({ projectId })
    for (const [key, value] of Object.entries(filter)) {
      const text = Array.isArray(value) ? value.join(',') : value
      if (text) query.set(key, text)
    }
    return `${base.value}/exports/tasks?${query}`
  }

  return { roadmapUrl, tasksUrl }
}
