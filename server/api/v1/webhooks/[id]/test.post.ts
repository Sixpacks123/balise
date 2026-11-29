import { defineEventHandler } from 'nuxt/server'
import { v1WebhookParamsSchema } from '#shared/schemas/v1'
import { testWebhook } from '../../../../v1/operations'

export default defineEventHandler(async (event) => {
  const auth = requireApiAuth(event)
  const { id } = readValidatedParams(event, v1WebhookParamsSchema)
  return testWebhook(useDb(), auth, await webhookConfig(), id)
})
