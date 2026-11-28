export function useAnnouncement() {
  const { loggedIn } = useUserSession()
  const { data } = useFetch('/api/announcement', { key: 'announcement', immediate: loggedIn.value, watch: [loggedIn] })
  return { announcement: computed(() => data.value?.announcement ?? '') }
}
