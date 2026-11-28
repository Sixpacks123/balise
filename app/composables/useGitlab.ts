import type { InternalApi } from 'nitropack/types'
import type { GitlabItemKind, LinkGitlabInput } from '#shared/schemas/gitlab'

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

  return { link, items, status, connect, disconnect }
}

export function useTaskGitlab(taskId: MaybeRefOrGetter<string | undefined>) {
  const { base } = useWorkspaceApi()
  const { data: items, refresh } = useFetch(() => `${base.value}/tasks/${toValue(taskId)}/gitlab`, {
    default: () => [],
    immediate: !!toValue(taskId),
    watch: false
  })
  watch(() => toValue(taskId), id => id && refresh())

  useActivityEvents((event) => {
    if (event.entityType === 'gitlab' && toValue(taskId)) refresh()
  })

  return { items }
}
