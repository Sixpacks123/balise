import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { planningParamsSchema } from '#shared/schemas/planning'
import { createRetroCardSchema } from '#shared/schemas/retros'
import { addRetroCard } from '../../../../../../services/retros'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, id } = readValidatedParams(event, planningParamsSchema)
  const input = await readValidatedBody(event, createRetroCardSchema)
  return addRetroCard(useDb(), user.id, workspaceId, id, input)
})
