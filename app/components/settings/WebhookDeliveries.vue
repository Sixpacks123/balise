<script setup lang="ts">
const props = defineProps<{ webhook: WebhookItem }>()
const open = defineModel<boolean>('open', { default: false })

const { deliveries, refresh, loading, test, resend } = useWebhookDeliveries(() => props.webhook.id)
const { run, busy } = useToastAction()
const { t, d } = useI18n()

const when = { dateStyle: 'short', timeStyle: 'medium' } as const
const statusColors = { success: 'success', pending: 'warning', failed: 'error' } as const

watch(open, value => value && refresh())

function eventLabel(event: string) {
  return event === 'ping' ? t('settings.webhooks.ping') : t(`settings.webhooks.events.${event.replace('.', '_')}`)
}

function outcome(delivery: WebhookDelivery) {
  const parts = [
    delivery.responseStatus ? `HTTP ${delivery.responseStatus}` : delivery.error,
    delivery.durationMs !== null ? t('settings.webhooks.duration', { ms: delivery.durationMs }) : null,
    delivery.attempts > 1 ? t('settings.webhooks.attempts', { count: delivery.attempts }) : null,
    delivery.status === 'pending' && delivery.nextAttemptAt ? t('settings.webhooks.nextAttempt', { date: d(new Date(delivery.nextAttemptAt), when) }) : null
  ]
  return parts.filter(Boolean).join(' · ')
}
</script>

<template>
  <USlideover v-model:open="open" :title="webhook.name" :description="t('settings.webhooks.deliveriesDescription')">
    <template #body>
      <div class="flex gap-2 mb-4">
        <UButton
          :label="t('settings.webhooks.test')"
          icon="i-lucide-send"
          :loading="busy"
          @click="run(test)"
        />
        <UButton
          :label="t('settings.webhooks.refresh')"
          icon="i-lucide-refresh-cw"
          color="neutral"
          variant="outline"
          :loading="loading"
          @click="refresh()"
        />
      </div>
      <p v-if="!deliveries.length" class="text-sm text-muted">
        {{ t('settings.webhooks.noDeliveries') }}
      </p>
      <ul v-else role="list" class="divide-y divide-default">
        <li v-for="delivery in deliveries" :key="delivery.id" class="py-3">
          <UCollapsible>
            <div class="flex items-center gap-3 cursor-pointer">
              <UBadge :label="t(`settings.webhooks.status.${delivery.status}`)" :color="statusColors[delivery.status]" variant="subtle" />
              <div class="text-sm flex-1 min-w-0">
                <p class="text-highlighted font-medium truncate">
                  {{ eventLabel(delivery.event) }}
                </p>
                <p class="text-muted text-xs truncate">
                  {{ d(new Date(delivery.createdAt), when) }} · {{ outcome(delivery) }}
                </p>
              </div>
              <UButton
                :label="t('settings.webhooks.resend')"
                icon="i-lucide-rotate-ccw"
                color="neutral"
                variant="ghost"
                size="sm"
                :disabled="busy"
                @click.stop="run(() => resend(delivery.id))"
              />
            </div>
            <template #content>
              <pre class="mt-2 p-3 rounded-md bg-elevated text-xs overflow-x-auto">{{ JSON.stringify(delivery.payload, null, 2) }}</pre>
            </template>
          </UCollapsible>
        </li>
      </ul>
    </template>
  </USlideover>
</template>
