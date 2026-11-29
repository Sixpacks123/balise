import type { InternalApi } from 'nitropack/types'
import type { ReleaseNotesOptions, CreateCycleInput, CreateMilestoneInput, CreateReleaseInput, UpdateCycleInput, UpdateMilestoneInput, UpdateReleaseInput } from '#shared/schemas/planning'

export type MilestoneItem = InternalApi['/api/workspaces/:workspaceId/milestones']['get'][number]
export type CycleItem = InternalApi['/api/workspaces/:workspaceId/cycles']['get'][number]
export type ReleaseItem = InternalApi['/api/workspaces/:workspaceId/releases']['get'][number]
export type PlanningKind = 'milestone' | 'cycle' | 'release'

type PlanningInput = {
  milestone: { create: CreateMilestoneInput, update: UpdateMilestoneInput }
  cycle: { create: CreateCycleInput, update: UpdateCycleInput }
  release: { create: CreateReleaseInput, update: UpdateReleaseInput }
}

const paths = { milestone: 'milestones', cycle: 'cycles', release: 'releases' } as const

export function usePlanning(projectId: MaybeRefOrGetter<string | undefined>) {
  const { workspaceId, base } = useWorkspaceApi()
  const options = (kind: PlanningKind) => ({
    key: computed(() => `${paths[kind]}-${workspaceId.value}-${toValue(projectId)}`),
    query: computed(() => ({ projectId: toValue(projectId) })),
    default: () => [],
    immediate: !!toValue(projectId),
    watch: [() => toValue(projectId)]
  })
  const { data: milestones, refresh: refreshMilestones } = useFetch(() => `${base.value}/milestones`, options('milestone'))
  const { data: cycles, refresh: refreshCycles } = useFetch(() => `${base.value}/cycles`, options('cycle'))
  const { data: releases, refresh: refreshReleases } = useFetch(() => `${base.value}/releases`, options('release'))
  const refreshers = { milestone: refreshMilestones, cycle: refreshCycles, release: refreshReleases }

  useActivityEvents(event => ['task', 'milestone'].includes(event.entityType), refreshMilestones)
  useActivityEvents(event => ['task', 'cycle'].includes(event.entityType), refreshCycles)
  useActivityEvents(event => ['task', 'release', 'gitlab'].includes(event.entityType), refreshReleases)

  async function create(kind: PlanningKind, input: PlanningInput[PlanningKind]['create']) {
    const url: string = `${base.value}/${paths[kind]}`
    await $fetch(url, { method: 'POST', body: input })
    await refreshers[kind]()
  }

  async function update<K extends PlanningKind>(kind: K, id: string, input: PlanningInput[K]['update']) {
    const url: string = `${base.value}/${paths[kind]}/${id}`
    await $fetch(url, { method: 'PATCH', body: input })
    await refreshers[kind]()
  }

  async function publishRelease(id: string) {
    await $fetch(`${base.value}/releases/${id}/gitlab`, { method: 'POST' })
    await refreshReleases()
  }

  /** A Markdown draft from the finished tasks of the release; nothing is saved until update. */
  function releaseNotes(id: string, query: ReleaseNotesOptions) {
    return $fetch(`${base.value}/releases/${id}/notes`, { query })
  }

  return { milestones, cycles, releases, create, update, publishRelease, releaseNotes }
}

export type PlanningReport = InternalApi['/api/workspaces/:workspaceId/cycles/:id/report']['get']

export function usePlanningReport(kind: 'cycle' | 'milestone', id: string) {
  const { workspaceId, base } = useWorkspaceApi()
  const { data: report, refresh } = useFetch(() => `${base.value}/${paths[kind]}/${id}/report`, {
    key: computed(() => `report-${workspaceId.value}-${id}`)
  })

  useActivityEvents(event => ['task', kind].includes(event.entityType), refresh)

  return { report }
}
