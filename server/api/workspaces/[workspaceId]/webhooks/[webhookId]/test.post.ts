import { defineEventHandler } from 'nuxt/server'
import { webhookParamsSchema } from '#shared/schemas/webhooks'
import { testWebhook } from '../../../../../services/webhooks'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, webhookId } = readValidatedParams(event, webhookParamsSchema)
  return testWebhook(useDb(), user.id, workspaceId, await webhookConfig(), webhookId)
})
