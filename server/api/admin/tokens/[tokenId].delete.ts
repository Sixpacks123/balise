import { defineEventHandler } from 'nuxt/server'
import { tokenIdParamsSchema } from '#shared/schemas/admin'
import { requireInstanceAdmin } from '../../../services/admin'
import { revokeApiTokenAsInstanceAdmin } from '../../../services/tokens'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { tokenId } = readValidatedParams(event, tokenIdParamsSchema)
  const db = useDb()
  await requireInstanceAdmin(db, user.id)
  const token = await revokeApiTokenAsInstanceAdmin(db, tokenId)
  await audit(event, { actorId: user.id, action: 'token.revoked', targetType: 'token', targetId: tokenId, data: { workspaceId: token.workspaceId } })
  return { ok: true }
})
