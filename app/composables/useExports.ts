import type { TaskFilter } from '#shared/schemas/planning'
import type { TaskSelectionExport } from '#shared/schemas/tasks'

export function useExports() {
  const { base } = useWorkspaceApi()

  function roadmapUrl(projectId: string, format: 'md' | 'docx') {
    return `${base.value}/exports/roadmap?${new URLSearchParams({ projectId, format })}`
  }

  function memoryUrl(projectId: string) {
    return `${base.value}/exports/memory?${new URLSearchParams({ projectId })}`
  }

  function tasksUrl(projectId: string, filter: TaskFilter) {
    const query = new URLSearchParams({ projectId })
    for (const [key, value] of Object.entries(filter)) {
      const text = Array.isArray(value) ? value.join(',') : value === true ? 'true' : value
      if (text) query.set(key, text)
    }
    return `${base.value}/exports/tasks?${query}`
  }

  function exportSelection(input: TaskSelectionExport) {
    return $fetch<Blob>(`${base.value}/exports/selection`, { method: 'POST', body: input, responseType: 'blob' })
  }

  async function downloadSelection(input: TaskSelectionExport) {
    const url = URL.createObjectURL(await exportSelection(input))
    const link = document.createElement('a')
    link.href = url
    link.download = `tasks-${new Date().toISOString().slice(0, 10)}.${input.format}`
    link.click()
    URL.revokeObjectURL(url)
  }

  async function copySelectionMarkdown(taskIds: string[]) {
    const markdown = await (await exportSelection({ taskIds, format: 'md' })).text()
    await navigator.clipboard.writeText(markdown)
  }

  return { roadmapUrl, memoryUrl, tasksUrl, downloadSelection, copySelectionMarkdown }
}
