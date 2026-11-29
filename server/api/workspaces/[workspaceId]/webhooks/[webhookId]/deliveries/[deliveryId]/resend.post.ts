import { defineEventHandler } from 'nuxt/server'
import { webhookDeliveryParamsSchema } from '#shared/schemas/webhooks'
import { resendDelivery } from '../../../../../../../services/webhooks'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, webhookId, deliveryId } = readValidatedParams(event, webhookDeliveryParamsSchema)
  return resendDelivery(useDb(), user.id, workspaceId, await webhookConfig(), webhookId, deliveryId)
})
