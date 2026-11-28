<script setup lang="ts">
import { releaseNotesLocales, type ReleaseNotesOptions } from '#shared/schemas/planning'

const props = defineProps<{ release: ReleaseItem, projectId: string }>()
const open = defineModel<boolean>('open', { default: false })

const { t, locale } = useI18n()
const toast = useToast()
const { canEdit } = usePermissions()
const { update, releaseNotes } = usePlanning(() => props.projectId)

const notes = ref(props.release.notes)
const options = reactive<ReleaseNotesOptions>({ locale: locale.value === 'fr' ? 'fr' : 'en', refs: true })
const localeItems = releaseNotesLocales.map(value => ({ value, label: value === 'fr' ? 'Français' : 'English' }))
const busy = ref(false)

async function run(action: () => Promise<void>) {
  busy.value = true
  try {
    await action()
  } catch (error) {
    toast.add({ title: errorMessage(error), color: 'error' })
  }
  busy.value = false
}

function generate() {
  return run(async () => {
    notes.value = (await releaseNotes(props.release.id, options)).markdown
  })
}

function save() {
  return run(async () => {
    await update('release', props.release.id, { notes: notes.value })
    toast.add({ title: t('releaseNotes.saved'), color: 'success' })
  })
}

async function copy() {
  await navigator.clipboard.writeText(notes.value)
  toast.add({ title: t('releaseNotes.copied'), color: 'success' })
}

function download() {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([notes.value], { type: 'text/markdown' }))
  link.download = `${props.release.name}.md`
  link.click()
  URL.revokeObjectURL(link.href)
}
</script>

<template>
  <UModal
    v-model:open="open"
    :title="t('releaseNotes.title', { name: release.name })"
    :description="t('releaseNotes.description')"
    :ui="{ content: 'sm:max-w-2xl' }"
  >
    <template #body>
      <div class="space-y-4">
        <div class="flex flex-wrap items-end gap-3">
          <UFormField :label="t('releaseNotes.language')">
            <USelect v-model="options.locale" :items="localeItems" class="w-36" />
          </UFormField>
          <USwitch v-model="options.refs" :label="t('releaseNotes.refs')" class="mb-1.5" />
          <UButton
            :label="t('releaseNotes.generate')"
            icon="i-lucide-sparkles"
            color="neutral"
            variant="outline"
            :loading="busy"
            class="ms-auto"
            @click="generate"
          />
        </div>
        <UTextarea
          v-model="notes"
          :rows="14"
          autoresize
          :maxrows="24"
          :readonly="!canEdit"
          :placeholder="t('releaseNotes.placeholder')"
          class="w-full font-mono"
        />
      </div>
    </template>
    <template #footer>
      <div class="flex w-full flex-wrap justify-end gap-2">
        <UButton
          :label="t('releaseNotes.copy')"
          icon="i-lucide-copy"
          color="neutral"
          variant="ghost"
          :disabled="!notes"
          @click="copy"
        />
        <UButton
          :label="t('releaseNotes.download')"
          icon="i-lucide-download"
          color="neutral"
          variant="ghost"
          :disabled="!notes"
          @click="download"
        />
        <UButton
          v-if="canEdit"
          :label="t('common.save')"
          :loading="busy"
          @click="save"
        />
      </div>
    </template>
  </UModal>
</template>
