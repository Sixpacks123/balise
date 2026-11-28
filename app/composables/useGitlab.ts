import type { InternalApi } from 'nitropack/types'
import type { GitlabImportFilter, GitlabItemKind, GitlabSyncMode, LinkGitlabInput } from '#shared/schemas/gitlab'

export type GitlabItem = InternalApi['/api/workspaces/:workspaceId/projects/:projectId/gitlab-items']['get'][number]

export function useProjectGitlab(projectId: MaybeRefOrGetter<string>, kind: Ref<GitlabItemKind | undefined>) {
  const { base } = useWorkspaceApi()
  const url = computed((): `/api/workspaces/${string}/projects/${string}` => `${base.value}/projects/${toValue(projectId)}`)
  const { data: linkData, refresh: refreshLink } = useFetch(() => `${url.value}/gitlab`)
  const { data: items, refresh: refreshItems, status } = useFetch(() => `${url.value}/gitlab-items`, {
    query: computed(() => ({ kind: kind.value, limit: 100 })),
    default: () => []
  })
  const link = computed(() => linkData.value?.link ?? null)

  function refresh() {
    return Promise.all([refreshLink(), refreshItems()])
  }

  useActivityEvents((event) => {
    if (event.entityType === 'gitlab' && event.entityId === toValue(projectId)) refresh()
  })

  async function connect(input: LinkGitlabInput) {
    await $fetch(`${url.value}/gitlab`, { method: 'PUT', body: input })
    await refresh()
  }

  async function disconnect() {
    await $fetch(`${url.value}/gitlab`, { method: 'DELETE' })
    await refresh()
  }

  async function setMode(mode: GitlabSyncMode) {
    await $fetch(`${url.value}/gitlab`, { method: 'PATCH', body: { mode } })
    await refresh()
  }

  async function setFollowMergeRequests(followMergeRequests: boolean) {
    await $fetch(`${url.value}/gitlab`, { method: 'PATCH', body: { followMergeRequests } })
    await refresh()
  }

  async function setImportFilter(filter: Partial<GitlabImportFilter>) {
    await $fetch(`${url.value}/gitlab`, { method: 'PATCH', body: filter })
    await refresh()
  }

  async function importIssue(iid: number) {
    const task = await $fetch(`${url.value}/gitlab-import`, { method: 'POST', body: { iid } })
    await refreshItems()
    return task
  }

  return { link, items, status, connect, disconnect, setMode, setFollowMergeRequests, setImportFilter, importIssue }
}

export function useTaskGitlab(taskId: MaybeRefOrGetter<string | undefined>) {
  const { base } = useWorkspaceApi()
  const url = computed(() => `${base.value}/tasks/${toValue(taskId)}` as const)
  const { data: items, refresh: refreshItems } = useFetch(() => `${url.value}/gitlab`, {
    key: () => `gitlab-task-${toValue(taskId)}`,
    default: () => [],
    immediate: !!toValue(taskId),
    watch: false
  })
  const { data: sync, refresh: refreshIssue } = useFetch(() => `${url.value}/gitlab-issue`, {
    key: () => `gitlab-issue-${toValue(taskId)}`,
    immediate: !!toValue(taskId),
    watch: false
  })
  const issue = computed(() => sync.value?.issue ?? null)
  const twoWay = computed(() => sync.value?.twoWay ?? false)
  const creating = computed(() => sync.value?.creating ?? null)
  const openMergeRequest = computed(() => items.value.find(item => item.kind === 'merge_request' && item.state === 'opened') ?? null)

  function refresh() {
    return Promise.all([refreshItems(), refreshIssue()])
  }
  watch(() => toValue(taskId), id => id && refresh())

  useActivityEvents((event) => {
    if (!toValue(taskId)) return
    if (event.entityType === 'gitlab' || (event.entityType === 'task' && event.entityId === toValue(taskId))) refresh()
  })

  async function createIssue() {
    await $fetch(`${url.value}/gitlab-issue`, { method: 'POST' })
    await refresh()
  }

  async function linkIssue(iid: number) {
    await $fetch(`${url.value}/gitlab-issue`, { method: 'PUT', body: { iid } })
    await refresh()
  }

  async function createMergeRequest() {
    const mergeRequest = await $fetch(`${url.value}/gitlab-merge-request`, { method: 'POST' })
    await refreshItems()
    return mergeRequest
  }

  async function unlinkIssue() {
    await $fetch(`${url.value}/gitlab-issue`, { method: 'DELETE' })
    await refresh()
  }

  return { items, issue, twoWay, creating, openMergeRequest, createIssue, linkIssue, unlinkIssue, createMergeRequest }
}

export type MyMergeRequest = InternalApi['/api/workspaces/:workspaceId/merge-requests']['get']['mergeRequests'][number]

/** Open merge requests that the user reviews, is assigned or wrote, in the workspace's linked projects. */
export function useMyMergeRequests() {
  const { workspaceId, base } = useWorkspaceApi()
  const { data, refresh, status } = useFetch(() => `${base.value}/merge-requests`, {
    key: computed(() => `merge-requests-${workspaceId.value}`),
    immediate: !!workspaceId.value,
    watch: [workspaceId]
  })
  const linked = computed(() => data.value?.linked ?? true)
  const mergeRequests = computed(() => data.value?.mergeRequests ?? [])

  useActivityEvents((event) => {
    if (event.entityType === 'gitlab') refresh()
  })

  return { linked, mergeRequests, status }
}

export type TaskMergeRequest = Pick<GitlabItem, 'externalId' | 'state' | 'draft' | 'url' | 'pipeline'>

/** The merge request to show for each task of a project: its latest open one, else its latest. */
export function useTaskMergeRequests(projectId: MaybeRefOrGetter<string>) {
  const { base } = useWorkspaceApi()
  const { data, refresh } = useFetch(() => `${base.value}/projects/${toValue(projectId)}/gitlab-items`, {
    key: computed(() => `merge-requests-${toValue(projectId)}`),
    query: { kind: 'merge_request', limit: 200 },
    default: () => []
  })

  useActivityEvents((event) => {
    if (event.entityType === 'gitlab' && event.entityId === toValue(projectId)) refresh()
  })

  return computed(() => {
    const byTask: Record<string, TaskMergeRequest> = {}
    for (const item of data.value) {
      const current = item.taskId ? byTask[item.taskId] : undefined
      if (item.taskId && (!current || (current.state !== 'opened' && item.state === 'opened'))) byTask[item.taskId] = item
    }
    return byTask
  })
}
