import type { ExampleLocale, OnboardingStep } from '#shared/schemas/onboarding'

/** The activity that can complete a step. API tokens are personal and not in the activity log. */
const stepOf: Record<string, OnboardingStep> = { project: 'project', member: 'member', invitation: 'member', task: 'task', milestone: 'milestone', gitlab: 'gitlab' }

/** Getting-started checklist of the current workspace, for owners and admins, and its example project. */
export function useOnboarding() {
  const { workspaceId, base } = useWorkspaceApi()
  const { data: onboarding, refresh } = useFetch(() => `${base.value}/onboarding`, {
    key: computed(() => `onboarding-${workspaceId.value}`),
    immediate: !!workspaceId.value
  })

  useActivityEvents((event) => {
    const step = stepOf[event.entityType]
    // A project event can also create or delete the example project; a removal can undo a step already done.
    const undoes = ['deleted', 'removed', 'canceled', 'unlinked'].includes(event.action)
    if (step && !onboarding.value?.hidden && (step === 'project' || undoes || !onboarding.value?.steps.find(s => s.step === step)?.done)) {
      refresh()
    }
  })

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
