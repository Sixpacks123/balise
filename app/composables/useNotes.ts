import type { InternalApi } from 'nitropack/types'
import type { CreateNoteInput, UpdateNoteInput } from '#shared/schemas/memory'

export type NoteItem = InternalApi['/api/workspaces/:workspaceId/notes']['get'][number]

export function useNotes(projectId: MaybeRefOrGetter<string | undefined>) {
  const { workspaceId, base } = useWorkspaceApi()
  const { data: notes, refresh } = useFetch(() => `${base.value}/notes`, {
    key: computed(() => `notes-${workspaceId.value}-${toValue(projectId)}`),
    query: computed(() => ({ projectId: toValue(projectId) })),
    default: () => [],
    immediate: !!toValue(projectId),
    watch: [() => toValue(projectId)]
  })

  useActivityEvents((event) => {
    if (toValue(projectId) && ['note', 'task'].includes(event.entityType)) refresh()
  })

  async function create(input: Omit<CreateNoteInput, 'projectId'>) {
    await $fetch(`${base.value}/notes`, { method: 'POST', body: { ...input, projectId: toValue(projectId) } })
    await refresh()
  }

  async function update(id: string, input: UpdateNoteInput) {
    await $fetch(`${base.value}/notes/${id}`, { method: 'PATCH', body: input })
    await refresh()
  }

  async function remove(id: string) {
    await $fetch(`${base.value}/notes/${id}`, { method: 'DELETE' })
    await refresh()
  }

  return { notes, create, update, remove }
}
