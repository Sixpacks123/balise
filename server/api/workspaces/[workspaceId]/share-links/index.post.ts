import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { createShareLinkSchema } from '#shared/schemas/sharing'
import { workspaceParamsSchema } from '#shared/schemas/workspaces'
import { createShareLink } from '../../../../services/sharing'

/** The URL holds the secret: it is only returned here and on renewal. */
export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId } = readValidatedParams(event, workspaceParamsSchema)
  const { password, ...input } = await readValidatedBody(event, createShareLinkSchema)
  const passwordHash = password ? await hashPassword(password) : null
  const { link, token } = await createShareLink(useDb(), user.id, workspaceId, { ...input, passwordHash })
  await audit(event, {
    actorId: user.id,
    action: 'share_link.created',
    targetType: 'share_link',
    targetId: link.id,
    data: { workspaceId, projectId: link.projectId, releaseId: link.releaseId, expiresAt: link.expiresAt, hasPassword: link.hasPassword }
  })
  return { ...link, url: appUrl(event, `/share/${token}`) }
})
