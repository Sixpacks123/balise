import type { InternalApi } from 'nitropack/types'
import type { CreateWebhookInput, UpdateWebhookInput } from '#shared/schemas/webhooks'

export type WebhookItem = InternalApi['/api/workspaces/:workspaceId/webhooks']['get'][number]
export type WebhookDelivery = InternalApi['/api/workspaces/:workspaceId/webhooks/:webhookId/deliveries']['get'][number]

/** Outgoing webhooks of the workspace, for admins. Create and renewSecret return the secret, shown once. */
export function useWebhooks() {
  const { workspaceId, base } = useWorkspaceApi()
  const { data: webhooks, refresh } = useWorkspaceFetch(() => `${base.value}/webhooks`, {
    key: computed(() => `webhooks-${workspaceId.value}`)
  })

  useActivityEvents((event) => {
    if (event.entityType === 'webhook') refresh()
  })

  async function create(input: CreateWebhookInput) {
    const { secret } = await $fetch(`${base.value}/webhooks`, { method: 'POST', body: input })
    await refresh()
    return secret
  }

  async function update(id: string, input: UpdateWebhookInput) {
    await $fetch(`${base.value}/webhooks/${id}`, { method: 'PATCH', body: input })
    await refresh()
  }

  async function renewSecret(id: string) {
    const { secret } = await $fetch(`${base.value}/webhooks/${id}/secret`, { method: 'POST' })
    return secret
  }

  async function remove(id: string) {
    await $fetch(`${base.value}/webhooks/${id}`, { method: 'DELETE' })
    await refresh()
  }

  return { webhooks, create, update, renewSecret, remove }
}

/** The last 50 deliveries of a webhook. Test and resend send now and add a delivery. */
export function useWebhookDeliveries(webhookId: MaybeRefOrGetter<string>) {
  const { base } = useWorkspaceApi()
  const url = computed((): `/api/workspaces/${string}/webhooks/${string}` => `${base.value}/webhooks/${toValue(webhookId)}`)
  const { data: deliveries, refresh, status } = useFetch(() => `${url.value}/deliveries`, {
    key: computed(() => `webhook-deliveries-${toValue(webhookId)}`),
    default: () => []
  })

  async function test() {
    await $fetch(`${url.value}/test`, { method: 'POST' })
    await refresh()
  }

  async function resend(deliveryId: string) {
    await $fetch(`${url.value}/deliveries/${deliveryId}/resend`, { method: 'POST' })
    await refresh()
  }

  return { deliveries, refresh, loading: computed(() => status.value === 'pending'), test, resend }
}
