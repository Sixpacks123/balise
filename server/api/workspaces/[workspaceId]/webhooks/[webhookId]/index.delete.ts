import { defineEventHandler, setResponseStatus } from 'nuxt/server'
import { webhookParamsSchema } from '#shared/schemas/webhooks'
import { deleteWebhook } from '../../../../../services/webhooks'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, webhookId } = readValidatedParams(event, webhookParamsSchema)
  await deleteWebhook(useDb(), user.id, workspaceId, webhookId)
  setResponseStatus(event, 204)
})
