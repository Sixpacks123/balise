import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { createCycleSchema } from '#shared/schemas/planning'
import { workspaceParamsSchema } from '#shared/schemas/workspaces'
import { createCycle } from '../../../../services/planning'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId } = readValidatedParams(event, workspaceParamsSchema)
  const input = await readValidatedBody(event, createCycleSchema)
  return createCycle(useDb(), user.id, workspaceId, input)
})
