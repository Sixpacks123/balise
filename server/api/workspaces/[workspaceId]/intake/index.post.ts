import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { createIntakeRequestSchema } from '#shared/schemas/intake'
import { workspaceParamsSchema } from '#shared/schemas/workspaces'
import { createIntakeRequest } from '../../../../services/intake'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId } = readValidatedParams(event, workspaceParamsSchema)
  const input = await readValidatedBody(event, createIntakeRequestSchema)
  return createIntakeRequest(useDb(), user.id, workspaceId, input)
})
