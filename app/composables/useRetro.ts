import type { InternalApi } from 'nitropack/types'
import type { CreateRetroCardInput, RetroTaskInput, UpdateRetroCardInput } from '#shared/schemas/retros'

export type RetroItem = InternalApi['/api/workspaces/:workspaceId/cycles/:id/retro']['get']
export type RetroCardItem = RetroItem['cards'][number]

export function useRetro(cycleId: MaybeRefOrGetter<string>) {
  const { workspaceId, base } = useWorkspaceApi()
  const { data: retro, refresh } = useFetch(() => `${base.value}/cycles/${toValue(cycleId)}/retro`, {
    key: computed(() => `retro-${workspaceId.value}-${toValue(cycleId)}`)
  })

  const linkedTasks = computed(() => new Set([...retro.value?.cards ?? [], ...retro.value?.previous?.actions ?? []].flatMap(card => card.taskId ?? [])))

  useActivityEvents((event) => {
    if (event.entityType === 'retro' ? event.entityId === toValue(cycleId) : event.entityType === 'task' && linkedTasks.value.has(event.entityId)) refresh()
  })

  async function addCard(input: CreateRetroCardInput) {
    await $fetch(`${base.value}/cycles/${toValue(cycleId)}/retro/cards`, { method: 'POST', body: input })
    await refresh()
  }

  async function updateCard(id: string, input: UpdateRetroCardInput) {
    await $fetch(`${base.value}/retro-cards/${id}`, { method: 'PATCH', body: input })
    await refresh()
  }

  async function removeCard(id: string) {
    await $fetch(`${base.value}/retro-cards/${id}`, { method: 'DELETE' })
    await refresh()
  }

  async function vote(id: string) {
    await $fetch(`${base.value}/retro-cards/${id}/vote`, { method: 'POST' })
    await refresh()
  }

  async function setHidden(hidden: boolean) {
    await $fetch(`${base.value}/cycles/${toValue(cycleId)}/retro`, { method: 'PATCH', body: { hidden } })
    await refresh()
  }

  async function createTask(id: string, input: RetroTaskInput) {
    const task = await $fetch(`${base.value}/retro-cards/${id}/task`, { method: 'POST', body: input })
    await refresh()
    return task
  }

  return { retro, addCard, updateCard, removeCard, vote, setHidden, createTask }
}
