<script setup lang="ts">
import type { DropdownMenuItem } from '@nuxt/ui'

const { current } = useWorkspaces()
const { canManage } = usePermissions()
const { webhooks, update, renewSecret, remove } = useWebhooks()
const { projects } = useProjects()
const { run } = useToastAction()
const { t } = useI18n()

const formOpen = ref(false)
const editing = ref<WebhookItem>()
const viewing = ref<WebhookItem>()
const deliveriesOpen = ref(false)
const secret = ref('')

function openForm(webhook?: WebhookItem) {
  editing.value = webhook
  formOpen.value = true
}

function openDeliveries(webhook: WebhookItem) {
  viewing.value = webhook
  deliveriesOpen.value = true
}

function scope(webhook: WebhookItem) {
  return webhook.projectIds.length
    ? webhook.projectIds.map(id => projects.value.find(project => project.id === id)?.key).filter(Boolean).join(', ')
    : t('settings.webhooks.allProjects')
}

function actions(webhook: WebhookItem): DropdownMenuItem[] {
  return [
    { label: t('settings.webhooks.deliveries'), icon: 'i-lucide-history', onSelect: () => openDeliveries(webhook) },
    { label: t('common.edit'), icon: 'i-lucide-pencil', onSelect: () => openForm(webhook) },
    { label: t('settings.webhooks.renewSecret'), icon: 'i-lucide-key-round', onSelect: () => run(async () => { secret.value = await renewSecret(webhook.id) }) },
    { label: t('common.delete'), icon: 'i-lucide-trash', color: 'error', onSelect: () => run(() => remove(webhook.id)) }
  ]
}
</script>

<template>
  <div v-if="current" class="space-y-6">
    <UPageCard
      :title="t('settings.nav.webhooks')"
      :description="t('settings.webhooks.description')"
      variant="naked"
      orientation="horizontal"
    >
      <UButton
        v-if="canManage"
        :label="t('settings.webhooks.create')"
        icon="i-lucide-plus"
        class="w-fit lg:ms-auto"
        @click="openForm()"
      />
    </UPageCard>

    <UAlert
      v-if="!canManage"
      color="neutral"
      variant="subtle"
      icon="i-lucide-lock"
      :title="t('settings.webhooks.adminsOnly')"
    />

    <template v-else>
      <UAlert
        v-if="secret"
        color="success"
        variant="subtle"
        icon="i-lucide-key-round"
        :title="t('settings.webhooks.copySecret')"
        :close="true"
        @update:open="secret = ''"
      >
        <template #description>
          <p class="font-mono break-all select-all">
            {{ secret }}
          </p>
        </template>
      </UAlert>

      <UPageCard variant="subtle" :ui="{ container: 'p-0 sm:p-0 gap-y-0', wrapper: 'items-stretch' }">
        <p v-if="!webhooks.length" class="p-4 text-sm text-muted">
          {{ t('settings.webhooks.empty') }}
        </p>
        <ul v-else role="list" class="divide-y divide-default">
          <li v-for="webhook in webhooks" :key="webhook.id" class="flex items-center justify-between gap-3 py-3 px-4 sm:px-6">
            <button type="button" class="text-sm min-w-0 text-left" @click="openDeliveries(webhook)">
              <p class="text-highlighted font-medium truncate flex items-center gap-2">
                {{ webhook.name }}
                <UBadge
                  v-if="webhook.disabledReason"
                  :label="t('settings.webhooks.disabled')"
                  color="error"
                  variant="subtle"
                  size="sm"
                />
              </p>
              <p class="text-muted truncate">
                {{ webhook.url }}
              </p>
              <p class="text-dimmed text-xs truncate">
                {{ t('settings.webhooks.summary', { count: webhook.events.length }) }} · {{ scope(webhook) }}
              </p>
              <p v-if="webhook.disabledReason" class="text-error text-xs">
                {{ webhook.disabledReason }}
              </p>
            </button>
            <div class="flex items-center gap-2 shrink-0">
              <USwitch
                :model-value="webhook.enabled"
                :aria-label="t('settings.webhooks.enabled')"
                @update:model-value="enabled => run(() => update(webhook.id, { enabled }))"
              />
              <UDropdownMenu :items="actions(webhook)">
                <UButton
                  icon="i-lucide-ellipsis-vertical"
                  color="neutral"
                  variant="ghost"
                  :aria-label="t('settings.webhooks.actions')"
                />
              </UDropdownMenu>
            </div>
          </li>
        </ul>
      </UPageCard>

      <SettingsWebhookModal v-model:open="formOpen" :webhook="editing" @created="value => secret = value" />
      <SettingsWebhookDeliveries v-if="viewing" v-model:open="deliveriesOpen" :webhook="viewing" />
    </template>
  </div>
</template>
