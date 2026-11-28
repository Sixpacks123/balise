type Progress = { total: number, done: number }

export type MilestoneItem = { id: string, projectId: string, name: string, description: string, targetDate: string | null, closedAt: string | null, progress: Progress }
export type CycleItem = { id: string, projectId: string, name: string, startDate: string, endDate: string, progress: Progress }
export type ReleaseItem = { id: string, projectId: string, name: string, description: string, targetDate: string | null, releasedAt: string | null, progress: Progress }

export function usePlanning(projectId: MaybeRefOrGetter<string | undefined>) {
  const { current } = useWorkspaces()
  const options = {
    query: computed(() => ({ projectId: toValue(projectId) })),
    default: () => [],
    immediate: !!toValue(projectId),
    watch: [() => toValue(projectId)]
  }
  const { data: milestones, refresh: refreshMilestones } = useFetch<MilestoneItem[]>(() => `/api/workspaces/${current.value?.id}/milestones`, options)
  const { data: cycles, refresh: refreshCycles } = useFetch<CycleItem[]>(() => `/api/workspaces/${current.value?.id}/cycles`, options)
  const { data: releases, refresh: refreshReleases } = useFetch<ReleaseItem[]>(() => `/api/workspaces/${current.value?.id}/releases`, options)

  useActivityEvents((event) => {
    if (['task', 'milestone'].includes(event.entityType)) refreshMilestones()
    if (['task', 'cycle'].includes(event.entityType)) refreshCycles()
    if (['task', 'release'].includes(event.entityType)) refreshReleases()
  })

  return { milestones, cycles, releases, refreshMilestones, refreshCycles, refreshReleases }
}
