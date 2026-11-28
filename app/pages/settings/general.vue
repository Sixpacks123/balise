<script setup lang="ts">
import type { FormSubmitEvent } from '@nuxt/ui'
import { renameWorkspaceSchema, type CreateWorkspaceInput } from '#shared/schemas/workspaces'

const { current } = useWorkspaces()
const { members } = useMembers()
const { canManage, isOwner } = usePermissions()
const { rename, transfer, remove } = useWorkspaceSettings()
const toast = useToast()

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
  return run(() => rename(event.data.name), 'Workspace renamed')
}

function onTransfer() {
  return run(async () => {
    await transfer(transferTo.value!)
    transferTo.value = undefined
  }, 'Ownership transferred')
}

function onDelete() {
  return run(async () => {
    await remove()
    deleteOpen.value = false
    await navigateTo('/')
  }, 'Workspace deleted')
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
        title="Workspace"
        description="Settings shared by all members of this workspace."
        variant="naked"
        orientation="horizontal"
        class="mb-4"
      >
        <UButton
          v-if="canManage"
          type="submit"
          label="Save changes"
          color="neutral"
          class="w-fit lg:ms-auto"
        />
      </UPageCard>

      <UPageCard variant="subtle">
        <UFormField
          name="name"
          label="Name"
          required
          class="flex max-sm:flex-col justify-between items-start gap-4"
        >
          <UInput v-model="state.name" />
        </UFormField>
      </UPageCard>
    </UForm>

    <template v-if="isOwner">
      <UPageCard title="Transfer ownership" description="The new owner gets full control. You stay in the workspace as admin." variant="subtle">
        <div class="flex flex-wrap items-center gap-4">
          <USelect
            v-model="transferTo"
            :items="transferItems"
            placeholder="Choose a member"
            class="w-72"
          />
          <UButton
            label="Transfer"
            color="neutral"
            :disabled="!transferTo"
            @click="onTransfer"
          />
        </div>
      </UPageCard>

      <UPageCard
        title="Delete workspace"
        description="Deletes all projects, tasks and settings of this workspace. This cannot be undone."
        variant="subtle"
        orientation="horizontal"
      >
        <UButton
          label="Delete workspace"
          color="error"
          class="w-fit lg:ms-auto"
          @click="deleteOpen = true"
        />
      </UPageCard>

      <UModal v-model:open="deleteOpen" title="Delete workspace" :description="`Type ${current.name} to confirm.`">
        <template #body>
          <div class="space-y-4">
            <UInput v-model="confirmName" :placeholder="current.name" class="w-full" />
            <UButton
              label="Delete forever"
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
