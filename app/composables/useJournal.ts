import type { InternalApi } from 'nitropack/types'

export type Journal = InternalApi['/api/workspaces/:workspaceId/journal']['get']
export type JournalDay = Journal['days'][number]
export type TeamJournal = InternalApi['/api/workspaces/:workspaceId/projects/:projectId/journal']['get']

/** Days are counted in the browser's time zone, which the server does not know: journals load in the browser only. */
const timeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone

/** The signed-in member's journal over a period, with their note of each day. */
export function useJournal(period: MaybeRefOrGetter<{ from: string, to: string }>) {
  const { workspaceId, base } = useWorkspaceApi()
  const { user } = useUserSession()
  const query = computed(() => ({ ...toValue(period), timeZone: timeZone() }))
  const { data: journal, refresh, status } = useFetch(() => `${base.value}/journal`, {
    key: computed(() => `journal-${workspaceId.value}-${query.value.from}-${query.value.to}`),
    query,
    server: false,
    immediate: !!workspaceId.value,
    watch: [workspaceId]
  })

  useActivityEvents((event) => {
    const mine = event.actorId === user.value?.id
    if (event.entityType === 'gitlab' || (mine && ['task', 'comment', 'journal_note'].includes(event.entityType))) refresh()
  })

  async function saveNote(day: string, body: string) {
    await $fetch(`${base.value}/journal/notes/${day}`, { method: 'PUT', body: { body } })
    await refresh()
  }

  /** Another period, read once: for the daily copy and the Markdown export. */
  function read(from: string, to: string) {
    return $fetch(`${base.value}/journal`, { query: { from, to, timeZone: timeZone() } })
  }

  return { journal, status, saveNote, read }
}

/** What each member did in a project on a day. */
export function useTeamJournal(projectId: MaybeRefOrGetter<string>, date: MaybeRefOrGetter<string>) {
  const { base } = useWorkspaceApi()
  const query = computed(() => ({ date: toValue(date), timeZone: timeZone() }))
  const { data: journal, refresh, status } = useFetch(() => `${base.value}/projects/${toValue(projectId)}/journal`, {
    key: computed(() => `team-journal-${toValue(projectId)}-${query.value.date}`),
    query,
    server: false
  })

  useActivityEvents((event) => {
    if (['task', 'comment', 'gitlab'].includes(event.entityType)) refresh()
  })

  return { journal, status }
}
