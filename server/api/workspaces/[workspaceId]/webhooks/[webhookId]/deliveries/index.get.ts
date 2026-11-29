import { defineEventHandler } from 'nuxt/server'
import { webhookParamsSchema } from '#shared/schemas/webhooks'
import { listDeliveries } from '../../../../../../services/webhooks'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, webhookId } = readValidatedParams(event, webhookParamsSchema)
  return listDeliveries(useDb(), user.id, workspaceId, webhookId)
})
