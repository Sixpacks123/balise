<script setup lang="ts">
import type { FormSubmitEvent } from '@nuxt/ui'
import { createLabelSchema, labelColors, type CreateLabelInput } from '#shared/schemas/tasks'

const { current } = useWorkspaces()
const { labels, refresh } = useLabels()
const toast = useToast()
const canCreate = computed(() => current.value?.role !== 'viewer')
const canDelete = computed(() => current.value?.role === 'owner' || current.value?.role === 'admin')

const state = reactive<CreateLabelInput>({ name: '', color: 'neutral' })

async function run(request: () => Promise<unknown>) {
  try {
    await request()
  } catch (error) {
    toast.add({ title: errorMessage(error), color: 'error' })
  }
  await refresh()
}

function onSubmit(event: FormSubmitEvent<CreateLabelInput>) {
  return run(async () => {
    await $fetch(`/api/workspaces/${current.value?.id}/labels`, { method: 'POST', body: event.data })
    state.name = ''
  })
}

function remove(id: string) {
  return run(() => $fetch(`/api/workspaces/${current.value?.id}/labels/${id}`, { method: 'DELETE' }))
}
</script>

<template>
  <div v-if="current" class="space-y-6">
    <UPageCard
      title="Labels"
      description="Labels are shared by all projects of the workspace."
      variant="naked"
    />

    <UPageCard v-if="canCreate" variant="subtle">
      <UForm
        :schema="createLabelSchema"
        :state="state"
        class="flex flex-wrap items-end gap-4"
        @submit="onSubmit"
      >
        <UFormField label="Name" name="name">
          <UInput v-model="state.name" placeholder="bug" />
        </UFormField>
        <UFormField label="Color" name="color">
          <USelect v-model="state.color" :items="[...labelColors]" class="w-32" />
        </UFormField>
        <UButton type="submit" label="Add label" color="neutral" />
      </UForm>
    </UPageCard>

    <UPageCard variant="subtle" :ui="{ container: 'p-0 sm:p-0 gap-y-0', wrapper: 'items-stretch' }">
      <p v-if="!labels.length" class="p-4 text-sm text-muted">
        No labels yet.
      </p>
      <ul v-else role="list" class="divide-y divide-default">
        <li v-for="label in labels" :key="label.id" class="flex items-center justify-between gap-3 py-3 px-4 sm:px-6">
          <UBadge :label="label.name" :color="label.color" variant="subtle" />
          <UButton
            v-if="canDelete"
            label="Delete"
            color="error"
            variant="ghost"
            @click="remove(label.id)"
          />
        </li>
      </ul>
    </UPageCard>
  </div>
</template>
