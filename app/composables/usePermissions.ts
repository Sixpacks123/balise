export function usePermissions() {
  const { current } = useWorkspaces()
  const role = computed(() => current.value?.role)

  return {
    role,
    canEdit: computed(() => !!role.value && role.value !== 'viewer'),
    canManage: computed(() => role.value === 'admin' || role.value === 'owner'),
    isOwner: computed(() => role.value === 'owner')
  }
}
