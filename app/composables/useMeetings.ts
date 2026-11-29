import type { InternalApi } from 'nitropack/types'
import type { CreateMeetingBody, MeetingLocale, UpdateMeetingBody } from '#shared/schemas/meetings'

export type MeetingItem = InternalApi['/api/workspaces/:workspaceId/meetings']['get'][number]
export type MeetingDetail = InternalApi['/api/workspaces/:workspaceId/meetings/:meetingId']['get']

export function useMeetings(projectId: MaybeRefOrGetter<string | undefined>) {
  const { workspaceId, base } = useWorkspaceApi()
  const { data: meetings, refresh } = useFetch(() => `${base.value}/meetings`, {
    key: computed(() => `meetings-${workspaceId.value}-${toValue(projectId)}`),
    query: computed(() => ({ projectId: toValue(projectId) })),
    default: () => [],
    immediate: !!toValue(projectId),
    watch: [() => toValue(projectId)]
  })

  useActivityEvents((event) => {
    if (toValue(projectId) && event.entityType === 'meeting') refresh()
  })

  async function create(input: Omit<CreateMeetingBody, 'projectId'>) {
    const meeting = await $fetch(`${base.value}/meetings`, { method: 'POST', body: { ...input, projectId: toValue(projectId) } })
    await refresh()
    return meeting
  }

  async function remove(id: string) {
    await $fetch(`${base.value}/meetings/${id}`, { method: 'DELETE' })
    await refresh()
  }

  return { meetings, create, remove }
}

export function useMeeting(meetingId: MaybeRefOrGetter<string | undefined>) {
  const { base } = useWorkspaceApi()
  const { locale } = useI18n()
  const url = computed((): `/api/workspaces/${string}/meetings/${string}` => `${base.value}/meetings/${toValue(meetingId)}`)
  const { data: meeting, refresh, clear } = useFetch(() => url.value, {
    immediate: !!toValue(meetingId),
    watch: false
  })
  watch(() => toValue(meetingId), id => id ? refresh() : clear())

  // Only the meeting itself and the tasks its actions became: other tasks of the workspace change nothing here.
  useActivityEvents((event) => {
    if (!toValue(meetingId)) return
    const ownTask = event.entityType === 'task' && meeting.value?.actions.some(action => action.task?.id === event.entityId)
    if (ownTask || (event.entityType === 'meeting' && event.entityId === toValue(meetingId))) refresh()
  })

  async function update(input: UpdateMeetingBody) {
    meeting.value = await $fetch(url.value, { method: 'PATCH', body: input })
  }

  async function createTasks(actions: string[]) {
    meeting.value = await $fetch(`${url.value}/tasks`, { method: 'POST', body: { actions } })
  }

  const exportOptions = computed(() => ({ locale: locale.value as MeetingLocale, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone }))
  const exportUrl = computed(() => `${url.value}/export?${new URLSearchParams(exportOptions.value)}`)

  function send() {
    return $fetch(`${url.value}/send`, { method: 'POST', body: exportOptions.value })
  }

  return { meeting, update, createTasks, exportUrl, send }
}
