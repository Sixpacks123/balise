import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { createRiskSchema } from '#shared/schemas/registers'
import { workspaceParamsSchema } from '#shared/schemas/workspaces'
import { createRisk } from '../../../../services/registers'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId } = readValidatedParams(event, workspaceParamsSchema)
  const input = await readValidatedBody(event, createRiskSchema)
  return createRisk(useDb(), user.id, workspaceId, input)
})
