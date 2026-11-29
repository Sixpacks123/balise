import { defineEventHandler, setResponseStatus } from 'nuxt/server'
import { v1WebhookParamsSchema } from '#shared/schemas/v1'
import { deleteWebhook } from '../../../../v1/operations'

export default defineEventHandler(async (event) => {
  const auth = requireApiAuth(event)
  const { id } = readValidatedParams(event, v1WebhookParamsSchema)
  await deleteWebhook(useDb(), auth, id)
  setResponseStatus(event, 204)
})
