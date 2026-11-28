<script setup lang="ts">
import type { FormSubmitEvent } from '@nuxt/ui'
import { renameWorkspaceSchema, type CreateWorkspaceInput } from '#shared/schemas/workspaces'

const { current } = useWorkspaces()
const { members } = useMembers()
const { canManage, isOwner } = usePermissions()
const { rename, transfer, remove } = useWorkspaceSettings()
const toast = useToast()
const { t } = useI18n()

const state = reactive<CreateWorkspaceInput>({ name: '' })
watch(() => current.value?.name, (name) => {
  state.name = name ?? ''
}, { immediate: true })

const transferTo = ref<string>()
const transferItems = computed(() => members.value.filter(m => m.role !== 'owner').map(m => ({ label: `${m.name} (${m.email})`, value: m.userId })))
const deleteOpen = ref(false)
const confirmName = ref('')

async function run(action: () => Promise<unknown>, success: string) {
  try {
    await action()
    toast.add({ title: success, color: 'success' })
  } catch (error) {
    toast.add({ title: errorMessage(error), color: 'error' })
  }
}

function onRename(event: FormSubmitEvent<CreateWorkspaceInput>) {
  return run(() => rename(event.data.name), t('settings.general.renamed'))
}

function onTransfer() {
  return run(async () => {
    await transfer(transferTo.value!)
    transferTo.value = undefined
  }, t('settings.general.transferred'))
}

function onDelete() {
  return run(async () => {
    await remove()
    deleteOpen.value = false
    await navigateTo('/')
  }, t('settings.general.deleted'))
}
</script>

<template>
  <div v-if="current" class="space-y-6">
    <UForm
      :schema="renameWorkspaceSchema"
      :state="state"
      :disabled="!canManage"
      @submit="onRename"
    >
      <UPageCard
        :title="t('settings.general.title')"
        :description="t('settings.general.description')"
        variant="naked"
        orientation="horizontal"
        class="mb-4"
      >
        <UButton
          v-if="canManage"
          type="submit"
          :label="t('profile.save')"
          class="w-fit lg:ms-auto"
        />
      </UPageCard>

      <UPageCard variant="subtle">
        <UFormField
          name="name"
          :label="t('common.name')"
          required
          class="flex max-sm:flex-col justify-between items-start gap-4"
        >
          <UInput v-model="state.name" />
        </UFormField>
      </UPageCard>
    </UForm>

    <IntakeFormSettings v-if="canManage" :project-id="null" />

    <template v-if="isOwner">
      <UPageCard :title="t('settings.general.transferTitle')" :description="t('settings.general.transferDescription')" variant="subtle">
        <div class="flex flex-wrap items-center gap-4">
          <USelect
            v-model="transferTo"
            :items="transferItems"
            :placeholder="t('settings.general.chooseMember')"
            class="w-72"
          />
          <UButton
            :label="t('settings.general.transfer')"
            icon="i-lucide-arrow-right-left"
            :disabled="!transferTo"
            @click="onTransfer"
          />
        </div>
      </UPageCard>

      <UPageCard
        :title="t('settings.general.deleteTitle')"
        :description="t('settings.general.deleteDescription')"
        variant="subtle"
        orientation="horizontal"
      >
        <UButton
          :label="t('settings.general.deleteTitle')"
          icon="i-lucide-trash"
          color="error"
          class="w-fit lg:ms-auto"
          @click="deleteOpen = true"
        />
      </UPageCard>

      <UModal v-model:open="deleteOpen" :title="t('settings.general.deleteTitle')" :description="t('settings.general.confirm', { name: current.name })">
        <template #body>
          <div class="space-y-4">
            <UInput v-model="confirmName" :placeholder="current.name" class="w-full" />
            <UButton
              :label="t('settings.general.deleteForever')"
              icon="i-lucide-trash"
              color="error"
              :disabled="confirmName !== current.name"
              @click="onDelete"
            />
          </div>
        </template>
      </UModal>
    </template>
  </div>
</template>
