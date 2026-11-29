import { defineEventHandler, readValidatedBody, setResponseStatus } from 'nuxt/server'
import { v1CreateWebhookSchema } from '#shared/schemas/v1'
import { createWebhook } from '../../../v1/operations'

export default defineEventHandler(async (event) => {
  const auth = requireApiAuth(event)
  const input = await readValidatedBody(event, v1CreateWebhookSchema)
  const webhook = await createWebhook(useDb(), auth, await webhookConfig(), input)
  setResponseStatus(event, 201)
  return webhook
})
