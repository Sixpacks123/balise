export function useActivity(workspaceId: MaybeRefOrGetter<string>) {
  const { data: entries, refresh } = useFetch(() => `/api/workspaces/${toValue(workspaceId)}/activity`, { default: () => [] })

  useActivityEvents(() => refresh())

  return { entries }
}
