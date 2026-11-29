import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { createDecisionSchema } from '#shared/schemas/registers'
import { workspaceParamsSchema } from '#shared/schemas/workspaces'
import { createDecision } from '../../../../services/registers'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId } = readValidatedParams(event, workspaceParamsSchema)
  const input = await readValidatedBody(event, createDecisionSchema)
  return createDecision(useDb(), user.id, workspaceId, input)
})
