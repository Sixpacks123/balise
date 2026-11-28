<script setup lang="ts">
import type { DropdownMenuItem, FormSubmitEvent } from '@nuxt/ui'
import { assignOwnerSchema, type AssignOwnerInput } from '#shared/schemas/admin'

const { workspaces, assignOwner, join, remove } = useAdminWorkspaces()
const toast = useToast()
const { t, d } = useI18n()

const ownerTarget = ref<AdminWorkspace>()
const ownerState = reactive<AssignOwnerInput>({ email: '' })
const deleteTarget = ref<AdminWorkspace>()
const deleteConfirm = ref('')

async function run(action: () => Promise<unknown>, success: string) {
  try {
    await action()
    toast.add({ title: success, color: 'success' })
    return true
  } catch (error) {
    toast.add({ title: errorMessage(error), color: 'error' })
    return false
  }
}

function actions(workspace: AdminWorkspace): DropdownMenuItem[][] {
  return [[
    workspace.myRole
      ? { label: t('admin.workspaces.open'), icon: 'i-lucide-arrow-right', onSelect: () => openWorkspace(workspace) }
      : { label: t('admin.workspaces.join'), icon: 'i-lucide-log-in', onSelect: () => onJoin(workspace) },
    ...(workspace.owners.length ? [] : [{ label: t('admin.workspaces.assignOwner'), icon: 'i-lucide-crown', onSelect: () => openOwner(workspace) }])
  ], [
    { label: t('admin.workspaces.delete'), icon: 'i-lucide-trash', color: 'error', onSelect: () => openDelete(workspace) }
  ]]
}

function openWorkspace(workspace: AdminWorkspace) {
  useWorkspaces().select(workspace.id)
  return navigateTo('/')
}

async function onJoin(workspace: AdminWorkspace) {
  if (await run(() => join(workspace.id), t('admin.workspaces.joined', { name: workspace.name }))) {
    await navigateTo('/')
  }
}

function openOwner(workspace: AdminWorkspace) {
  ownerState.email = ''
  ownerTarget.value = workspace
}

async function onOwner(event: FormSubmitEvent<AssignOwnerInput>) {
  const workspace = ownerTarget.value!
  if (await run(() => assignOwner(workspace.id, event.data), t('admin.workspaces.ownerAssigned', { name: workspace.name }))) {
    ownerTarget.value = undefined
  }
}

function openDelete(workspace: AdminWorkspace) {
  deleteConfirm.value = ''
  deleteTarget.value = workspace
}

async function onDelete() {
  const workspace = deleteTarget.value!
  if (await run(() => remove(workspace.id), t('admin.workspaces.deleted', { name: workspace.name }))) {
    deleteTarget.value = undefined
  }
}
</script>

<template>
  <div>
    <UPageCard
      :title="t('admin.workspaces.title')"
      :description="t('admin.workspaces.description')"
      variant="naked"
      class="mb-4"
    />

    <UPageCard variant="subtle" :ui="{ container: 'p-0 sm:p-0 gap-y-0', wrapper: 'items-stretch' }">
      <p v-if="!workspaces.length" class="p-4 text-sm text-muted">
        {{ t('admin.workspaces.empty') }}
      </p>
      <ul v-else role="list" class="divide-y divide-default">
        <li
          v-for="workspace in workspaces"
          :key="workspace.id"
          class="flex items-center justify-between gap-3 py-3 px-4 sm:px-6"
        >
          <div class="text-sm min-w-0">
            <p class="text-highlighted font-medium truncate">
              {{ workspace.name }}
              <UBadge
                v-if="!workspace.owners.length"
                :label="t('admin.workspaces.noOwner')"
                icon="i-lucide-user-x"
                color="warning"
                variant="subtle"
                size="sm"
              />
              <UBadge
                v-if="workspace.myRole"
                :label="t(`roles.${workspace.myRole}`)"
                icon="i-lucide-user-check"
                variant="subtle"
                size="sm"
              />
            </p>
            <p class="text-muted truncate">
              {{ workspace.owners.length ? workspace.owners.map(owner => owner.name).join(', ') : t('admin.workspaces.noActiveOwner') }}
            </p>
            <p class="text-muted text-xs">
              {{ t('admin.workspaces.counts', { members: workspace.members, projects: workspace.projects, tasks: workspace.tasks }) }}
              ·
              {{ workspace.lastActivityAt ? t('admin.workspaces.lastActivity', { date: d(new Date(workspace.lastActivityAt)) }) : t('admin.workspaces.noActivity') }}
            </p>
          </div>
          <UDropdownMenu :items="actions(workspace)" :content="{ align: 'end' }">
            <UButton
              icon="i-lucide-ellipsis-vertical"
              color="neutral"
              variant="ghost"
              :aria-label="t('admin.workspaces.actions')"
            />
          </UDropdownMenu>
        </li>
      </ul>
    </UPageCard>

    <UModal
      :open="!!ownerTarget"
      :title="t('admin.workspaces.assignOwner')"
      :description="t('admin.workspaces.assignOwnerHelp', { name: ownerTarget?.name ?? '' })"
      @update:open="ownerTarget = undefined"
    >
      <template #body>
        <UForm
          :schema="assignOwnerSchema"
          :state="ownerState"
          class="space-y-4"
          @submit="onOwner"
        >
          <UFormField :label="t('common.email')" name="email">
            <UInput
              v-model="ownerState.email"
              type="email"
              class="w-full"
              autofocus
            />
          </UFormField>
          <UButton type="submit" :label="t('admin.workspaces.assignOwner')" />
        </UForm>
      </template>
    </UModal>

    <UModal
      :open="!!deleteTarget"
      :title="t('admin.workspaces.delete')"
      :description="t('admin.workspaces.deleteHelp', { name: deleteTarget?.name ?? '' })"
      @update:open="deleteTarget = undefined"
    >
      <template #body>
        <UFormField :label="t('admin.workspaces.typeName', { name: deleteTarget?.name ?? '' })">
          <UInput v-model="deleteConfirm" class="w-full" />
        </UFormField>
      </template>
      <template #footer>
        <div class="flex justify-end gap-2 w-full">
          <UButton
            :label="t('common.cancel')"
            color="neutral"
            variant="ghost"
            @click="deleteTarget = undefined"
          />
          <UButton
            :label="t('admin.workspaces.delete')"
            icon="i-lucide-trash"
            color="error"
            :disabled="deleteConfirm !== deleteTarget?.name"
            @click="onDelete"
          />
        </div>
      </template>
    </UModal>
  </div>
</template>
