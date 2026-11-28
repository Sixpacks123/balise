import type { CreateCalendarFeedInput, UpdateCalendarFeedInput } from '#shared/schemas/calendar'

/** The member's own iCal URLs: the token is only returned in the URL given on creation. */
export function useCalendarFeeds() {
  const { workspaceId, base } = useWorkspaceApi()
  const { data: feeds, refresh } = useFetch(() => `${base.value}/calendar-feeds`, {
    key: computed(() => `calendar-feeds-${workspaceId.value}`),
    default: () => [],
    immediate: !!workspaceId.value,
    watch: [workspaceId]
  })

  async function create(input: Partial<CreateCalendarFeedInput>) {
    const feed = await $fetch(`${base.value}/calendar-feeds`, { method: 'POST', body: input })
    await refresh()
    return feed
  }

  async function update(id: string, input: UpdateCalendarFeedInput) {
    await $fetch(`${base.value}/calendar-feeds/${id}`, { method: 'PATCH', body: input })
    await refresh()
  }

  async function remove(id: string) {
    await $fetch(`${base.value}/calendar-feeds/${id}`, { method: 'DELETE' })
    await refresh()
  }

  return { feeds, create, update, remove }
}
