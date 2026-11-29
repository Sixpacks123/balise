import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { retroCardParamsSchema, retroTaskSchema } from '#shared/schemas/retros'
import { createRetroTask } from '../../../../../services/retros'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, cardId } = readValidatedParams(event, retroCardParamsSchema)
  const input = await readValidatedBody(event, retroTaskSchema)
  return createRetroTask(useDb(), user.id, workspaceId, cardId, input)
})
