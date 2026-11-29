import type { TableLayout } from '#shared/schemas/layouts'

/** The signed-in user's layout of a task table: of a project, or of the workspace list with `'all'`. */
export function useTableLayout(projectId: MaybeRefOrGetter<string | 'all' | undefined>) {
  const { workspaceId, base } = useWorkspaceApi()
  const { user } = useUserSession()
  const project = () => toValue(projectId) === 'all' ? undefined : toValue(projectId)
  const { data: layout, refresh } = useFetch(() => `${base.value}/table-layout`, {
    key: computed(() => `table-layout-${workspaceId.value}-${toValue(projectId)}`),
    query: computed(() => ({ projectId: project() })),
    default: (): TableLayout => ({ order: [], hidden: [], widths: {} }),
    immediate: !!toValue(projectId) && !!workspaceId.value,
    watch: [() => toValue(projectId), workspaceId]
  })

  useActivityEvents((event) => {
    if (event.entityType === 'table_layout' && event.entityId === user.value?.id) refresh()
  })

  async function save(next: TableLayout) {
    layout.value = next
    await $fetch(`${base.value}/table-layout`, { method: 'PUT', body: { ...next, projectId: project() ?? null } })
  }

  return { layout, save }
}
