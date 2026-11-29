import { defineEventHandler, setResponseStatus } from 'nuxt/server'
import { shareLinkParamsSchema } from '#shared/schemas/sharing'
import { revokeShareLink } from '../../../../../services/sharing'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, linkId } = readValidatedParams(event, shareLinkParamsSchema)
  const link = await revokeShareLink(useDb(), user.id, workspaceId, linkId)
  await audit(event, { actorId: user.id, action: 'share_link.revoked', targetType: 'share_link', targetId: linkId, data: { workspaceId, projectId: link.projectId, releaseId: link.releaseId } })
  setResponseStatus(event, 204)
})
