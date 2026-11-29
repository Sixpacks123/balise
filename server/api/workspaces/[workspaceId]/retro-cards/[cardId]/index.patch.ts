import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { retroCardParamsSchema, updateRetroCardSchema } from '#shared/schemas/retros'
import { updateRetroCard } from '../../../../../services/retros'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, cardId } = readValidatedParams(event, retroCardParamsSchema)
  const input = await readValidatedBody(event, updateRetroCardSchema)
  await updateRetroCard(useDb(), user.id, workspaceId, cardId, input)
  return { ok: true }
})
