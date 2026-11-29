import { defineEventHandler } from 'nuxt/server'
import { decisionParamsSchema } from '#shared/schemas/registers'
import { deleteDecision } from '../../../../services/registers'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, decisionId } = readValidatedParams(event, decisionParamsSchema)
  await deleteDecision(useDb(), user.id, workspaceId, decisionId)
  return { ok: true }
})
