import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { createMilestoneSchema } from '#shared/schemas/planning'
import { workspaceParamsSchema } from '#shared/schemas/workspaces'
import { createMilestone } from '../../../../services/planning'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId } = readValidatedParams(event, workspaceParamsSchema)
  const input = await readValidatedBody(event, createMilestoneSchema)
  return createMilestone(useDb(), user.id, workspaceId, input)
})
