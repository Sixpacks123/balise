import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { planningParamsSchema } from '#shared/schemas/planning'
import { updateRetroSchema } from '#shared/schemas/retros'
import { setRetroHidden } from '../../../../../../services/retros'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, id } = readValidatedParams(event, planningParamsSchema)
  const { hidden } = await readValidatedBody(event, updateRetroSchema)
  await setRetroHidden(useDb(), user.id, workspaceId, id, hidden)
  return { ok: true }
})
