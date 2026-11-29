import type { InternalApi } from 'nitropack/types'
import type { CreateFolderInput, UpdateDocumentInput, UpdateFolderInput } from '#shared/schemas/documents'

type DocumentList = InternalApi['/api/workspaces/:workspaceId/documents']['get']
export type DocumentItem = DocumentList['documents'][number]
export type FolderItem = DocumentList['folders'][number]

/** Folders and documents of a project; task attachments are documents with a taskId. */
export function useDocuments(projectId: MaybeRefOrGetter<string | undefined>) {
  const { workspaceId, base } = useWorkspaceApi()
  const { data, refresh } = useFetch(() => `${base.value}/documents`, {
    key: computed(() => `documents-${workspaceId.value}-${toValue(projectId)}`),
    query: computed(() => ({ projectId: toValue(projectId) })),
    default: () => ({ folders: [], documents: [] }),
    immediate: !!toValue(projectId),
    watch: [() => toValue(projectId)]
  })

  useActivityEvents((event) => {
    if (toValue(projectId) && ['document', 'folder', 'task'].includes(event.entityType)) refresh()
  })

  /** One request per file; documentId uploads a new version of that document. */
  async function upload(files: File[], fields: { folderId?: string | null, taskId?: string, documentId?: string } = {}) {
    try {
      for (const file of files) {
        const body = new FormData()
        body.append('projectId', toValue(projectId)!)
        for (const [name, value] of Object.entries(fields)) {
          if (value) body.append(name, value)
        }
        body.append('file', file)
        await $fetch(`${base.value}/documents`, { method: 'POST', body })
      }
    } finally {
      await refresh()
    }
  }

  async function update(id: string, input: UpdateDocumentInput) {
    await $fetch(`${base.value}/documents/${id}`, { method: 'PATCH', body: input })
    await refresh()
  }

  async function remove(id: string) {
    await $fetch(`${base.value}/documents/${id}`, { method: 'DELETE' })
    await refresh()
  }

  async function createFolder(input: Omit<CreateFolderInput, 'projectId'>) {
    await $fetch(`${base.value}/document-folders`, { method: 'POST', body: { ...input, projectId: toValue(projectId) } })
    await refresh()
  }

  async function updateFolder(id: string, input: UpdateFolderInput) {
    await $fetch(`${base.value}/document-folders/${id}`, { method: 'PATCH', body: input })
    await refresh()
  }

  async function removeFolder(id: string) {
    await $fetch(`${base.value}/document-folders/${id}`, { method: 'DELETE' })
    await refresh()
  }

  function fileUrl(documentId: string, versionId?: string) {
    return `${base.value}/documents/${documentId}/file${versionId ? `?version=${versionId}` : ''}`
  }

  return {
    folders: computed(() => data.value.folders),
    documents: computed(() => data.value.documents),
    upload,
    update,
    remove,
    createFolder,
    updateFolder,
    removeFolder,
    fileUrl
  }
}
