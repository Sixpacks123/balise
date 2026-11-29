import { defineEventHandler } from 'nuxt/server'
import { retroCardParamsSchema } from '#shared/schemas/retros'
import { deleteRetroCard } from '../../../../../services/retros'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, cardId } = readValidatedParams(event, retroCardParamsSchema)
  await deleteRetroCard(useDb(), user.id, workspaceId, cardId)
  return { ok: true }
})
