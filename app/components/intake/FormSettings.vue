<script setup lang="ts">
/** The public form of a project, or of the workspace when `projectId` is null. */
const props = defineProps<{ projectId: string | null }>()

const { t } = useI18n()
const toast = useToast()
const { copy } = useClipboard()
const { form, create, update, renew, remove } = useIntakeForm(() => props.projectId)

const link = computed(() => form.value && import.meta.client ? new URL(`/forms/${form.value.token}`, window.location.origin).toString() : '')
const title = ref('')
const intro = ref('')
watch(form, (value) => {
  title.value = value?.title ?? ''
  intro.value = value?.intro ?? ''
}, { immediate: true })

async function run(action: () => Promise<unknown>, success?: string) {
  try {
    await action()
    if (success) toast.add({ title: success, color: 'success' })
  } catch (error) {
    toast.add({ title: errorMessage(error), color: 'error' })
  }
}

function copyLink() {
  copy(link.value)
  toast.add({ title: t('intakeForm.copied'), color: 'success' })
}
</script>

<template>
  <UPageCard :title="t('intakeForm.title')" :description="t(projectId ? 'intakeForm.descriptionProject' : 'intakeForm.descriptionWorkspace')" variant="subtle">
    <UButton
      v-if="!form"
      :label="t('intakeForm.create')"
      icon="i-lucide-link"
      class="w-fit"
      @click="run(create)"
    />
    <div v-else class="space-y-4">
      <USwitch
        :model-value="form.enabled"
        :label="t('intakeForm.enabled')"
        :description="t('intakeForm.enabledHelp')"
        @update:model-value="enabled => run(() => update({ enabled }))"
      />
      <UFormField :label="t('intakeForm.link')">
        <div class="flex gap-2">
          <UInput :model-value="link" readonly class="flex-1" />
          <UButton
            :label="t('intakeForm.copy')"
            icon="i-lucide-copy"
            color="neutral"
            variant="outline"
            @click="copyLink"
          />
        </div>
      </UFormField>
      <UFormField :label="t('intakeForm.formTitle')">
        <UInput v-model="title" class="w-full" @change="title.trim() && run(() => update({ title: title.trim() }), t('intakeForm.saved'))" />
      </UFormField>
      <UFormField :label="t('intakeForm.intro')" :description="t('intakeForm.introHelp')">
        <UTextarea
          v-model="intro"
          :rows="3"
          class="w-full"
          @change="run(() => update({ intro }), t('intakeForm.saved'))"
        />
      </UFormField>
      <div class="flex flex-wrap gap-2">
        <UButton
          :label="t('intakeForm.renew')"
          icon="i-lucide-refresh-cw"
          color="neutral"
          variant="outline"
          @click="run(renew, t('intakeForm.renewed'))"
        />
        <UButton
          :label="t('intakeForm.delete')"
          icon="i-lucide-trash"
          color="error"
          variant="ghost"
          @click="run(remove)"
        />
      </div>
    </div>
  </UPageCard>
</template>
