<script setup lang="ts">
import type { FormSubmitEvent } from '@nuxt/ui'
import { createLabelSchema, labelColors, type CreateLabelInput } from '#shared/schemas/tasks'

const { current } = useWorkspaces()
const { labels, create, remove: removeLabel } = useLabels()
const toast = useToast()
const { t } = useI18n()
const { canEdit: canCreate, canManage: canDelete } = usePermissions()

const state = reactive<CreateLabelInput>({ name: '', color: 'neutral' })
const colorItems = labelColors.map(color => ({ label: color, value: color, chip: { color } }))

async function run(request: () => Promise<unknown>) {
  try {
    await request()
  } catch (error) {
    toast.add({ title: errorMessage(error), color: 'error' })
  }
}

function onSubmit(event: FormSubmitEvent<CreateLabelInput>) {
  return run(async () => {
    await create(event.data)
    state.name = ''
  })
}

function remove(id: string) {
  return run(() => removeLabel(id))
}
</script>

<template>
  <div v-if="current" class="space-y-6">
    <UPageCard
      :title="t('settings.nav.labels')"
      :description="t('settings.labels.description')"
      variant="naked"
    />

    <UPageCard v-if="canCreate" variant="subtle">
      <UForm
        :schema="createLabelSchema"
        :state="state"
        class="flex flex-wrap items-end gap-4"
        @submit="onSubmit"
      >
        <UFormField :label="t('common.name')" name="name">
          <UInput v-model="state.name" placeholder="bug" />
        </UFormField>
        <UFormField :label="t('settings.labels.color')" name="color">
          <USelect v-model="state.color" :items="colorItems" class="w-36" />
        </UFormField>
        <UBadge
          :label="state.name || 'bug'"
          :color="state.color"
          icon="i-lucide-tag"
          variant="soft"
          class="rounded-full mb-1.5"
        />
        <UButton
          type="submit"
          :label="t('settings.labels.add')"
          icon="i-lucide-plus"
          color="neutral"
        />
      </UForm>
    </UPageCard>

    <UPageCard variant="subtle" :ui="{ container: 'p-0 sm:p-0 gap-y-0', wrapper: 'items-stretch' }">
      <p v-if="!labels.length" class="p-4 text-sm text-muted">
        {{ t('settings.labels.empty') }}
      </p>
      <ul v-else role="list" class="divide-y divide-default">
        <li v-for="label in labels" :key="label.id" class="flex items-center justify-between gap-3 py-3 px-4 sm:px-6">
          <UBadge
            :label="label.name"
            :color="label.color"
            icon="i-lucide-tag"
            variant="soft"
            class="rounded-full"
          />
          <UButton
            v-if="canDelete"
            :label="t('common.delete')"
            icon="i-lucide-trash"
            color="error"
            variant="ghost"
            @click="remove(label.id)"
          />
        </li>
      </ul>
    </UPageCard>
  </div>
</template>
