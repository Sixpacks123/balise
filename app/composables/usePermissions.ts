export function usePermissions() {
  const { current } = useWorkspaces()
  const { projects } = useProjects()
  const route = useRoute()
  const projectRole = computed(() => {
    const key = route.params.key
    return typeof key === 'string' ? projects.value.find(project => project.key === key.toUpperCase())?.role : undefined
  })
  // On a project page, the project role replaces the workspace role.
  const role = computed(() => projectRole.value ?? current.value?.role)

  return {
    role,
    canEdit: computed(() => role.value === 'member' || role.value === 'admin' || role.value === 'owner'),
    canComment: computed(() => !!role.value && role.value !== 'viewer'),
    canSeeActivity: computed(() => !!role.value && role.value !== 'guest'),
    canSeeEpics: computed(() => !!current.value && current.value.role !== 'guest'),
    canManage: computed(() => role.value === 'admin' || role.value === 'owner'),
    isOwner: computed(() => current.value?.role === 'owner')
  }
}
