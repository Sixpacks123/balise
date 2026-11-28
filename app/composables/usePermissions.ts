export function usePermissions() {
  const { current } = useWorkspaces()
  const role = computed(() => current.value?.role)

  return {
    role,
    canEdit: computed(() => role.value === 'member' || role.value === 'admin' || role.value === 'owner'),
    canComment: computed(() => !!role.value && role.value !== 'viewer'),
    canSeeActivity: computed(() => !!role.value && role.value !== 'guest'),
    canManage: computed(() => role.value === 'admin' || role.value === 'owner'),
    isOwner: computed(() => role.value === 'owner')
  }
}
