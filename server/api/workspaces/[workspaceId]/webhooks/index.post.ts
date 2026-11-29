import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { createWebhookSchema } from '#shared/schemas/webhooks'
import { workspaceParamsSchema } from '#shared/schemas/workspaces'
import { createWebhook } from '../../../../services/webhooks'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId } = readValidatedParams(event, workspaceParamsSchema)
  const input = await readValidatedBody(event, createWebhookSchema)
  return createWebhook(useDb(), user.id, workspaceId, await webhookConfig(), input)
})
