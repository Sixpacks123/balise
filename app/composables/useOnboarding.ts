import type { ExampleLocale } from '#shared/schemas/onboarding'

/** Getting-started checklist of the current workspace, for owners and admins, and its example project. */
export function useOnboarding() {
  const { workspaceId, base } = useWorkspaceApi()
  const { data: onboarding, refresh } = useFetch(() => `${base.value}/onboarding`, {
    key: computed(() => `onboarding-${workspaceId.value}`),
    immediate: !!workspaceId.value
  })

  useActivityEvents(() => refresh())

  async function setHidden(hidden: boolean) {
    onboarding.value = await $fetch(`${base.value}/onboarding`, { method: 'PATCH', body: { hidden } })
  }

  return { onboarding, setHidden }
}

/** The example project is created and deleted from the checklist, the Projects page and the new workspace dialog. */
export function useExampleProject() {
  const { base } = useWorkspaceApi()
  const { refresh } = useProjects()

  async function create(locale: ExampleLocale) {
    const project = await $fetch(`${base.value}/projects/example`, { method: 'POST', body: { locale } })
    await refresh()
    return project
  }

  async function remove(projectId: string) {
    await $fetch(`${base.value}/projects/${projectId}`, { method: 'DELETE' })
    await refresh()
  }

  return { create, remove }
}
