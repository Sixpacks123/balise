import type { PublicIntakeInput, UpdateIntakeFormInput } from '#shared/schemas/intake'

/** The public form of a project, or of the workspace when `projectId` is null. For admins. */
export function useIntakeForm(projectId: MaybeRefOrGetter<string | null>) {
  const { workspaceId, base } = useWorkspaceApi()
  const { data, refresh } = useFetch(() => `${base.value}/intake-forms`, {
    key: computed(() => `intake-form-${workspaceId.value}-${toValue(projectId) ?? 'workspace'}`),
    query: computed(() => ({ projectId: toValue(projectId) ?? undefined })),
    immediate: !!workspaceId.value,
    watch: [workspaceId, () => toValue(projectId)]
  })
  const form = computed(() => data.value?.form ?? null)

  useActivityEvents((event) => {
    if (event.entityType === 'intake_form') refresh()
  })

  async function create() {
    await $fetch(`${base.value}/intake-forms`, { method: 'POST', body: { projectId: toValue(projectId) } })
    await refresh()
  }

  async function update(input: UpdateIntakeFormInput) {
    await $fetch(`${base.value}/intake-forms/${form.value!.id}`, { method: 'PATCH', body: input })
    await refresh()
  }

  async function renew() {
    await $fetch(`${base.value}/intake-forms/${form.value!.id}/token`, { method: 'POST' })
    await refresh()
  }

  async function remove() {
    await $fetch(`${base.value}/intake-forms/${form.value!.id}`, { method: 'DELETE' })
    await refresh()
  }

  return { form, create, update, renew, remove }
}

/** The public page of a form, for people without an account. */
export function usePublicIntakeForm(token: MaybeRefOrGetter<string>) {
  const { data: form, error } = useFetch(() => `/api/forms/${toValue(token)}`)

  async function send(input: PublicIntakeInput) {
    await $fetch(`/api/forms/${toValue(token)}`, { method: 'POST', body: input })
  }

  return { form, error, send }
}
