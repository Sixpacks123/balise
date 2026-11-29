import { defineEventHandler } from 'nuxt/server'
import { retroCardParamsSchema } from '#shared/schemas/retros'
import { toggleRetroVote } from '../../../../../services/retros'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, cardId } = readValidatedParams(event, retroCardParamsSchema)
  return toggleRetroVote(useDb(), user.id, workspaceId, cardId)
})
