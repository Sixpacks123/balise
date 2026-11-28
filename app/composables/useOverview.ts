import type { InternalApi } from 'nitropack/types'

export type Overview = InternalApi['/api/me/overview']['get']

export function useOverview() {
  const { data: overview, refresh } = useFetch('/api/me/overview', { key: 'overview' })

  useActivityEvents((event) => {
    if (event.entityType === 'task') refresh()
  })

  return { overview }
}
