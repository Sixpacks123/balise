/** Name of the instance for everyone; announcement and default invitation role once signed in. */
export function useInstance() {
  const { loggedIn } = useUserSession()
  const { data } = useFetch('/api/instance', { key: 'instance', watch: [loggedIn] })
  return {
    name: computed(() => data.value?.name ?? 'Balise'),
    announcement: computed(() => data.value && 'announcement' in data.value ? data.value.announcement : ''),
    defaultInviteRole: computed(() => data.value && 'defaultInviteRole' in data.value ? data.value.defaultInviteRole : 'member')
  }
}
