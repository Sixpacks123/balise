import { defineEventHandler } from 'nuxt/server'
import { sessionParamsSchema } from '#shared/schemas/auth'
import { revokeSession } from '../../../services/sessions'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { sessionId } = readValidatedParams(event, sessionParamsSchema)
  await revokeSession(useDb(), user.id, sessionId)
  return { ok: true }
})
