import { defineEventHandler } from 'nuxt/server'
import { shareLinkParamsSchema } from '#shared/schemas/sharing'
import { renewShareLink } from '../../../../../services/sharing'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId, linkId } = readValidatedParams(event, shareLinkParamsSchema)
  const { link, token } = await renewShareLink(useDb(), user.id, workspaceId, linkId)
  await audit(event, { actorId: user.id, action: 'share_link.renewed', targetType: 'share_link', targetId: linkId, data: { workspaceId, projectId: link.projectId, releaseId: link.releaseId } })
  return { ...link, url: appUrl(event, `/share/${token}`) }
})
