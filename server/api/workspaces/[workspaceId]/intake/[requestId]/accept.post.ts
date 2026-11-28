import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { acceptIntakeRequestSchema, intakeParamsSchema } from '#shared/schemas/intake'
import { acceptIntakeRequest } from '../../../../../services/intake'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, requestId } = readValidatedParams(event, intakeParamsSchema)
  const input = await readValidatedBody(event, acceptIntakeRequestSchema)
  return acceptIntakeRequest(useDb(), user.id, workspaceId, requestId, input)
})
