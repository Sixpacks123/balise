import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { planningParamsSchema, updateMilestoneSchema } from '#shared/schemas/planning'
import { updateMilestone } from '../../../../services/planning'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, id } = readValidatedParams(event, planningParamsSchema)
  const input = await readValidatedBody(event, updateMilestoneSchema)
  return updateMilestone(useDb(), user.id, workspaceId, id, input)
})
