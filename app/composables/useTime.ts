import type { InternalApi } from 'nitropack/types'
import type { LogTimeInput, TimeEntryQuery, UpdateTimeEntryInput } from '#shared/schemas/time'

export type TimeEntryItem = InternalApi['/api/workspaces/:workspaceId/time-entries']['get'][number]

/** Time entries of the visible projects, filtered by task, person, project or period. */
export function useTimeEntries(query: MaybeRefOrGetter<TimeEntryQuery>) {
  const { workspaceId, base } = useWorkspaceApi()
  const { data: entries, refresh } = useWorkspaceFetch(() => `${base.value}/time-entries`, {
    key: computed(() => `time-entries-${workspaceId.value}-${JSON.stringify(toValue(query))}`),
    query: computed(() => toValue(query))
  })

  useActivityEvents((event) => {
    if (event.entityType === 'task' && event.action.startsWith('time_')) refresh()
  })

  async function log(taskId: string, input: LogTimeInput) {
    await $fetch(`${base.value}/tasks/${taskId}/time-entries`, { method: 'POST', body: input })
    await refresh()
  }

  async function update(id: string, changes: UpdateTimeEntryInput) {
    await $fetch(`${base.value}/time-entries/${id}`, { method: 'PATCH', body: changes })
    await refresh()
  }

  async function remove(id: string) {
    await $fetch(`${base.value}/time-entries/${id}`, { method: 'DELETE' })
    await refresh()
  }

  return { entries, log, update, remove }
}

/** The running timer of the signed-in user. */
export function useTimer() {
  const { workspaceId, base } = useWorkspaceApi()
  const { user } = useUserSession()
  const { data: timer, refresh } = useFetch(() => `${base.value}/timer`, {
    key: computed(() => `timer-${workspaceId.value}`),
    default: () => null,
    immediate: !!workspaceId.value
  })

  useActivityEvents((event) => {
    if (event.entityType === 'timer' && event.entityId === user.value?.id) refresh()
  })

  async function start(taskId: string) {
    timer.value = await $fetch(`${base.value}/tasks/${taskId}/timer`, { method: 'POST', body: { day: localDay() } })
  }

  async function stop() {
    await $fetch(`${base.value}/timer`, { method: 'DELETE' })
    timer.value = null
  }

  async function cancel() {
    await $fetch(`${base.value}/timer/cancel`, { method: 'POST' })
    timer.value = null
  }

  return { timer, start, stop, cancel }
}

/** A duration in minutes as `1 h 30` or `1h 30m`, in the current language. */
export function useDuration() {
  const { t, n } = useI18n()
  return (minutes: number) => {
    const hours = Math.floor(minutes / 60)
    const rest = minutes % 60
    if (!hours) return t('time.minutes', { minutes: rest })
    return rest ? t('time.hoursMinutes', { hours: n(hours), minutes: String(rest).padStart(2, '0') }) : t('time.hours', { hours: n(hours) })
  }
}
