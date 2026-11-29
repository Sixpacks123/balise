import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { updateWebhookSchema, webhookParamsSchema } from '#shared/schemas/webhooks'
import { updateWebhook } from '../../../../../services/webhooks'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, webhookId } = readValidatedParams(event, webhookParamsSchema)
  const input = await readValidatedBody(event, updateWebhookSchema)
  return updateWebhook(useDb(), user.id, workspaceId, await webhookConfig(), webhookId, input)
})
