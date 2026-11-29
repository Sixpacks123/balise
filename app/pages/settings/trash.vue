<script setup lang="ts">
import type { TrashItem } from '~/composables/useTrash'

const { items, restore, purge } = useTrash()
const { projects } = useProjects()
const { run } = useToastAction()
const { t, d } = useI18n()

const purging = ref<TrashItem>()

function roleOn(item: TrashItem) {
  return projects.value.find(project => project.id === item.projectId)?.role
}

const canRestore = (item: TrashItem) => ['member', 'admin', 'owner'].includes(roleOn(item) ?? '')
const canPurge = (item: TrashItem) => ['admin', 'owner'].includes(roleOn(item) ?? '')

function onPurge() {
  const item = purging.value!
  purging.value = undefined
  return run(() => purge(item.id))
}
</script>

<template>
  <div class="space-y-6">
    <UPageCard
      :title="t('settings.nav.trash')"
      :description="t('settings.trash.description')"
      variant="naked"
    />

    <UPageCard variant="subtle" :ui="{ container: 'p-0 sm:p-0 gap-y-0', wrapper: 'items-stretch' }">
      <p v-if="!items.length" class="p-4 text-sm text-muted">
        {{ t('settings.trash.empty') }}
      </p>
      <ul v-else role="list" class="divide-y divide-default">
        <li v-for="item in items" :key="item.id" class="flex flex-wrap items-center justify-between gap-3 py-3 px-4 sm:px-6">
          <div class="min-w-0 text-sm">
            <p class="font-medium truncate">
              {{ item.ref }} {{ item.title }}
            </p>
            <p class="text-muted">
              {{ item.projectName }} · {{ t('settings.trash.deleted', { name: item.deletedByName ?? t('activity.formerUser'), date: d(new Date(item.deletedAt!), { dateStyle: 'medium', timeStyle: 'short' }) }) }}
              <template v-if="item.subtasks">
                · {{ t('settings.trash.subtasks', { count: item.subtasks }, item.subtasks) }}
              </template>
            </p>
            <p class="text-dimmed">
              {{ t('settings.trash.purgeOn', { date: d(new Date(item.purgeAt), { dateStyle: 'medium' }) }) }}
            </p>
          </div>
          <div class="flex gap-1.5">
            <UButton
              v-if="canRestore(item)"
              :label="t('settings.trash.restore')"
              icon="i-lucide-undo-2"
              color="neutral"
              variant="outline"
              @click="run(() => restore([item.id]), t('settings.trash.restored'))"
            />
            <UButton
              v-if="canPurge(item)"
              :label="t('settings.trash.purge')"
              icon="i-lucide-trash"
              color="error"
              variant="ghost"
              @click="purging = item"
            />
          </div>
        </li>
      </ul>
    </UPageCard>

    <UModal
      :open="!!purging"
      :title="t('settings.trash.purgeTitle', { ref: purging?.ref })"
      :description="t('settings.trash.purgeDescription')"
      @update:open="open => !open && (purging = undefined)"
    >
      <template #footer>
        <div class="flex justify-end gap-2 w-full">
          <UButton
            :label="t('common.cancel')"
            color="neutral"
            variant="ghost"
            @click="purging = undefined"
          />
          <UButton
            :label="t('settings.trash.purge')"
            icon="i-lucide-trash"
            color="error"
            @click="onPurge"
          />
        </div>
      </template>
    </UModal>
  </div>
</template>
