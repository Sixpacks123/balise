import { defineEventHandler } from 'nuxt/server'
import { workspaceParamsSchema } from '#shared/schemas/workspaces'
import { joinWorkspaceAsAdmin } from '../../../../services/admin-workspaces'

export default defineEventHandler(async (event) => {
  const { user } = await requireUserSession(event)
  const { workspaceId } = readValidatedParams(event, workspaceParamsSchema)
  const workspace = await joinWorkspaceAsAdmin(useDb(), user.id, workspaceId)
  await audit(event, { actorId: user.id, action: 'workspace.admin_joined', targetType: 'workspace', targetId: workspaceId, data: { name: workspace.name } })
  return workspace
})
