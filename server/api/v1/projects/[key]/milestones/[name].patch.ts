import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { v1PlanningParamsSchema, v1UpdateMilestoneSchema } from '#shared/schemas/v1'
import { updateMilestone } from '../../../../../v1/operations'

export default defineEventHandler(async (event) => {
  const auth = requireApiAuth(event)
  const { key, name } = readValidatedParams(event, v1PlanningParamsSchema)
  const input = await readValidatedBody(event, v1UpdateMilestoneSchema)
  return updateMilestone(useDb(), auth, key, name, input)
})
