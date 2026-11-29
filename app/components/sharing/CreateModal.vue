<script setup lang="ts">
import { shareExpiries } from '#shared/schemas/sharing'

/** Creates a public link to the roadmap of a project, or to one release when given. */
const props = defineProps<{ projectId: string, release?: { id: string, name: string } }>()
const open = defineModel<boolean>('open', { default: false })

const { t } = useI18n()
const toast = useToast()
const { run, busy } = useToastAction()
const { create } = useShareLinks()

const expiry = ref<string>('30')
const expiryItems = computed(() => [
  ...shareExpiries.map(days => ({ value: String(days), label: t('sharing.expiry.days', { count: days }) })),
  { value: 'never', label: t('sharing.expiry.never') }
])
const password = ref('')
const showNotes = ref(true)
const url = ref('')

function onCreate() {
  return run(async () => {
    const link = await create({
      projectId: props.projectId,
      releaseId: props.release?.id ?? null,
      expiresInDays: expiry.value === 'never' ? null : Number(expiry.value) as typeof shareExpiries[number],
      password: password.value || null,
      showNotes: showNotes.value
    })
    url.value = link.url
  })
}

async function copy() {
  await navigator.clipboard.writeText(url.value)
  toast.add({ title: t('sharing.copied'), color: 'success' })
}
</script>

<template>
  <UModal
    v-model:open="open"
    :title="release ? t('sharing.titleRelease', { name: release.name }) : t('sharing.titleRoadmap')"
    :description="t('sharing.description')"
  >
    <template #body>
      <div v-if="url" class="space-y-3">
        <UAlert
          color="success"
          variant="subtle"
          icon="i-lucide-link"
          :title="t('sharing.created')"
          :description="t('sharing.createdHelp')"
        />
        <UInput :model-value="url" readonly class="w-full font-mono">
          <template #trailing>
            <UButton
              icon="i-lucide-copy"
              color="neutral"
              variant="link"
              size="sm"
              :aria-label="t('sharing.copy')"
              @click="copy"
            />
          </template>
        </UInput>
      </div>
      <div v-else class="space-y-4">
        <UFormField :label="t('sharing.expiry.label')">
          <USelect v-model="expiry" :items="expiryItems" class="w-48" />
        </UFormField>
        <UFormField :label="t('sharing.password')" :hint="t('sharing.optional')" :description="t('sharing.passwordHelp')">
          <UInput
            v-model="password"
            type="password"
            autocomplete="new-password"
            class="w-full"
          />
        </UFormField>
        <USwitch v-model="showNotes" :label="t('sharing.showNotes')" />
      </div>
    </template>
    <template #footer>
      <div class="flex w-full justify-end gap-2">
        <UButton
          :label="url ? t('sharing.done') : t('common.cancel')"
          color="neutral"
          variant="ghost"
          @click="open = false"
        />
        <UButton
          v-if="!url"
          :label="t('sharing.create')"
          icon="i-lucide-share-2"
          :loading="busy"
          :disabled="password.length > 0 && password.length < 8"
          @click="onCreate"
        />
      </div>
    </template>
  </UModal>
</template>
