const refreshOn: Record<string, string[]> = {
  projects: ['project'],
  labels: ['label'],
  members: ['member']
}

function useWorkspaceList<T>(resource: 'projects' | 'labels' | 'members') {
  const { current } = useWorkspaces()
  const workspaceId = computed(() => current.value?.id)
  const { data, refresh } = useFetch<T[]>(() => `/api/workspaces/${workspaceId.value}/${resource}`, {
    key: computed(() => `${resource}-${workspaceId.value}`),
    default: () => [],
    immediate: !!workspaceId.value,
    watch: [workspaceId]
  })
  useActivityEvents((event) => {
    if (refreshOn[resource]!.includes(event.entityType)) {
      refresh()
    }
  })
  return { data, refresh, workspaceId }
}

export type ProjectItem = { id: string, key: string, name: string, description: string, archivedAt: string | null }
export type LabelItem = { id: string, name: string, color: 'primary' | 'secondary' | 'success' | 'info' | 'warning' | 'error' | 'neutral' }
export type MemberItem = { userId: string, name: string, email: string, role: 'owner' | 'admin' | 'member' | 'viewer' }

export function useProjects() {
  const { data, refresh, workspaceId } = useWorkspaceList<ProjectItem>('projects')
  return { projects: data, refresh, workspaceId }
}

export function useLabels() {
  const { data, refresh } = useWorkspaceList<LabelItem>('labels')
  return { labels: data, refresh }
}

export function useMembers() {
  const { data, refresh } = useWorkspaceList<MemberItem>('members')
  return { members: data, refresh }
}
