import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { v1UpdateWebhookSchema, v1WebhookParamsSchema } from '#shared/schemas/v1'
import { updateWebhook } from '../../../../v1/operations'

export default defineEventHandler(async (event) => {
  const auth = requireApiAuth(event)
  const { id } = readValidatedParams(event, v1WebhookParamsSchema)
  const input = await readValidatedBody(event, v1UpdateWebhookSchema)
  return updateWebhook(useDb(), auth, await webhookConfig(), id, input)
})
