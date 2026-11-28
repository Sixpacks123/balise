import { defineEventHandler, readValidatedBody } from 'nuxt/server'
import { assignOwnerSchema } from '#shared/schemas/admin'
import { workspaceParamsSchema } from '#shared/schemas/workspaces'
import { assignWorkspaceOwner } from '../../../../services/admin-workspaces'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId } = readValidatedParams(event, workspaceParamsSchema)
  const { email } = await readValidatedBody(event, assignOwnerSchema)
  const result = await assignWorkspaceOwner(useDb(), user.id, workspaceId, email)
  await audit(event, { actorId: user.id, action: 'workspace.owner_assigned', targetType: 'workspace', targetId: workspaceId, data: { userId: result.owner.id, email: result.owner.email } })
  return result
})
